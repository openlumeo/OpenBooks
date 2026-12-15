#[path = "../offline.rs"]
#[allow(dead_code)]
mod offline;
#[path = "../training/mod.rs"]
mod training;

use burn::{
    module::Module,
    nn::loss::CrossEntropyLossConfig,
    optim::{AdamWConfig, GradientsParams},
    prelude::*,
    store::{BurnpackStore, ModuleSnapshot},
    tensor::{Bool, Int, TensorData},
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use training::{
    Window,
    model::{Features, RoleNet},
};

fn main() {
    if let Err(error) = run() {
        eprintln!("train_roles: {error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if args.len() < 2 || args.len() > 4 || args.iter().any(|arg| arg == "--help" || arg == "-h") {
        println!("usage: train_roles DATA.json CANDIDATE_DIR [EPOCHS] [--smoke]");
        return if args.iter().any(|arg| arg == "--help" || arg == "-h") {
            Ok(())
        } else {
            Err("expected DATA.json and new CANDIDATE_DIR".into())
        };
    }
    let input = PathBuf::from(&args[0]);
    let output = PathBuf::from(&args[1]);
    if output.exists() {
        return Err(format!(
            "candidate directory already exists: {}",
            output.display()
        ));
    }
    let epochs = args
        .get(2)
        .and_then(|value| value.to_str())
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(1);
    let smoke = args.iter().any(|value| value == "--smoke");
    if epochs == 0 {
        return Err("epochs must be positive".into());
    }
    let raw =
        fs::read(&input).map_err(|error| format!("cannot read {}: {error}", input.display()))?;
    let dataset: Value =
        serde_json::from_slice(&raw).map_err(|error| format!("invalid dataset JSON: {error}"))?;
    let dataset = training::load_dataset(&dataset)?;
    let device = Device::flex().autodiff();
    device.seed(1);
    let (width, layers, heads, max_len) = if smoke {
        (16, 1, 2, 32)
    } else {
        (384, 6, 6, 512)
    };
    if dataset
        .train
        .iter()
        .chain(&dataset.validation)
        .chain(&dataset.calibration)
        .any(|row| row.w.len() > max_len)
    {
        return Err(format!("window exceeds model max length {max_len}"));
    }
    let mut model = RoleNet::new(&device, width, layers, heads, max_len);
    let mut optimizer = AdamWConfig::new().with_weight_decay(0.01).init();
    let role_loss = CrossEntropyLossConfig::new().init(&device);
    let type_loss = CrossEntropyLossConfig::new().init(&device);
    for _ in 0..epochs {
        for window in &dataset.train {
            let features = features(window, &device);
            let (role, vtype) = model.forward(features)?;
            let n = window.w.len();
            let indices = valid_indices(window);
            let roles = role_loss.forward(
                role.reshape([n, 6])
                    .select(0, ints1(indices.clone(), &device)),
                ints1(select_labels(&window.y, &indices), &device),
            );
            let types = type_loss.forward(
                vtype
                    .reshape([n, 4])
                    .select(0, ints1(indices.clone(), &device)),
                ints1(select_labels(&window.t, &indices), &device),
            );
            let loss = roles.mean() + types.mean() * 0.5;
            let grads = GradientsParams::from_grads(loss.backward(), &model);
            model = optimizer.step(3e-4, model, grads);
        }
    }
    let (validation_role_loss, validation_type_loss) =
        evaluate(&model, &dataset.validation, &role_loss, &type_loss, &device)?;
    fs::create_dir(&output).map_err(|error| {
        format!(
            "candidate directory must be new ({}): {error}",
            output.display()
        )
    })?;
    let weight_path = output.join("model.burnpack");
    let mut store = BurnpackStore::from_file(&weight_path)
        .metadata("format", "Burnpack")
        .metadata("model", "RoleNet typed heads");
    model
        .valid()
        .save_into(&mut store)
        .map_err(|error| format!("cannot save Burnpack: {error}"))?;
    let weights_sha = sha256(&weight_path)?;
    let calibration = fit_calibration(&model, &dataset.calibration, &weights_sha, &device)?;
    if let Some(calibration_value) = calibration.as_ref() {
        write_new(&output.join("roles_calibration.json"), calibration_value)?;
    }
    let config = json!({"architecture":"RoleNet","width":width,"layers":layers,"heads":heads,"max_len":max_len,"epochs":epochs,"seed":1,"optimizer":"AdamW","learning_rate":0.0003,"weight_decay":0.01,"candidate_format":"Burnpack; not loadable by current ONNX serving path","smoke":smoke});
    write_new(&output.join("config.json"), &config)?;
    let metrics = json!({"train_windows":dataset.train.len(),"validation_windows":dataset.validation.len(),"calibration_windows":dataset.calibration.len(),"validation_role_loss":validation_role_loss,"validation_type_loss":validation_type_loss,"calibration":calibration.as_ref().map(|_| "fitted from disjoint document subsets").unwrap_or("unsupported: at least two distinct calibration documents are required"),"promotion":"not evaluated","note":"No real statements or OCR samples are included by this trainer."});
    write_new(&output.join("metrics.json"), &metrics)?;
    let training_data_sha = format!("{:x}", Sha256::digest(&raw));
    let calibration_sha = if calibration.is_some() {
        Some(sha256(&output.join("roles_calibration.json"))?)
    } else {
        None
    };
    let manifest = json!({"format_version":1,"weights_file":"model.burnpack","weights_sha256":weights_sha,"training_data_sha256":training_data_sha,"calibration_file":calibration.as_ref().map(|_| "roles_calibration.json"),"calibration_sha256":calibration_sha,"config_sha256":sha256(&output.join("config.json"))?,"metrics_sha256":sha256(&output.join("metrics.json"))?,"promoted":false});
    write_new(&output.join("candidate_manifest.json"), &manifest)?;
    println!("wrote unpromoted Rust candidate to {}", output.display());
    Ok(())
}

fn features(window: &Window, device: &Device) -> Features {
    let n = window.w.len();
    let boxes = &window.b;
    Features {
        word: ints(window.w.clone(), [1, n], device),
        shape: ints(window.s.clone(), [1, n], device),
        x0: ints(boxes.iter().map(|b| b[0]).collect(), [1, n], device),
        y0: ints(boxes.iter().map(|b| b[1]).collect(), [1, n], device),
        x1: ints(boxes.iter().map(|b| b[2]).collect(), [1, n], device),
        y1: ints(boxes.iter().map(|b| b[3]).collect(), [1, n], device),
        width: ints(boxes.iter().map(|b| b[2] - b[0]).collect(), [1, n], device),
        height: ints(boxes.iter().map(|b| b[3] - b[1]).collect(), [1, n], device),
        rank: ints(window.r.iter().map(|r| r[0]).collect(), [1, n], device),
        nmon: ints(window.r.iter().map(|r| r[1]).collect(), [1, n], device),
        headers: ints(
            window.h.iter().flatten().copied().collect(),
            [1, n * 3],
            device,
        ),
        padding: Tensor::<2, Bool>::from_data(TensorData::new(window.pad.clone(), [1, n]), device),
    }
}

fn ints(data: Vec<i64>, shape: [usize; 2], device: &Device) -> Tensor<2, Int> {
    Tensor::from_data(TensorData::new(data, shape), device)
}

fn ints1(data: Vec<i64>, device: &Device) -> Tensor<1, Int> {
    Tensor::from_data(TensorData::new(data.clone(), [data.len()]), device)
}

fn valid_indices(window: &Window) -> Vec<i64> {
    window
        .pad
        .iter()
        .enumerate()
        .filter_map(|(i, padded)| (!padded).then_some(i as i64))
        .collect()
}

fn select_labels(labels: &[i64], indices: &[i64]) -> Vec<i64> {
    indices.iter().map(|&i| labels[i as usize]).collect()
}

fn evaluate(
    model: &RoleNet,
    rows: &[Window],
    role_loss: &burn::nn::loss::CrossEntropyLoss,
    type_loss: &burn::nn::loss::CrossEntropyLoss,
    device: &Device,
) -> Result<(f32, f32), String> {
    let model = model.valid();
    let mut role_total = 0.0f32;
    let mut type_total = 0.0f32;
    for row in rows {
        let n = row.w.len();
        let (role, vtype) = model.forward(features(row, device))?;
        let indices = valid_indices(row);
        let role_values = role_loss
            .forward(
                role.reshape([n, 6])
                    .select(0, ints1(indices.clone(), device)),
                ints1(select_labels(&row.y, &indices), device),
            )
            .mean()
            .to_data();
        let type_values = type_loss
            .forward(
                vtype
                    .reshape([n, 4])
                    .select(0, ints1(indices.clone(), device)),
                ints1(select_labels(&row.t, &indices), device),
            )
            .mean()
            .to_data();
        role_total += role_values
            .as_slice::<f32>()
            .map_err(|error| error.to_string())?[0];
        type_total += type_values
            .as_slice::<f32>()
            .map_err(|error| error.to_string())?[0];
    }
    Ok((
        role_total / rows.len() as f32,
        type_total / rows.len() as f32,
    ))
}

fn fit_calibration(
    model: &RoleNet,
    rows: &[Window],
    weights_sha256: &str,
    device: &Device,
) -> Result<Option<Value>, String> {
    let documents: BTreeSet<_> = rows.iter().map(|row| row.document_id.as_str()).collect();
    if documents.len() < 2 {
        return Ok(None);
    }
    let temperature_docs: BTreeSet<_> = documents
        .iter()
        .enumerate()
        .filter_map(|(index, document)| (index % 2 == 0).then_some(*document))
        .collect();
    let model = model.valid();
    let mut values = CalibrationRows::default();
    for row in rows {
        let temperature = temperature_docs.contains(row.document_id.as_str());
        let (role, vtype) = model.forward(features(row, device))?;
        let n = row.w.len();
        let role_data = role.reshape([n, 6]).to_data();
        let type_data = vtype.reshape([n, 4]).to_data();
        let role_logits = role_data
            .as_slice::<f32>()
            .map_err(|error| error.to_string())?;
        let type_logits = type_data
            .as_slice::<f32>()
            .map_err(|error| error.to_string())?;
        for token in 0..n {
            if row.pad[token] {
                continue;
            }
            let sample_id = format!("{}:{token}", row.sample_id);
            let role_logits: Vec<f64> = role_logits[token * 6..(token + 1) * 6]
                .iter()
                .map(|&value| value as f64)
                .collect();
            let type_logits: Vec<f64> = type_logits[token * 4..(token + 1) * 4]
                .iter()
                .map(|&value| value as f64)
                .collect();
            let target = if temperature {
                &mut values.temperature
            } else {
                &mut values.conformal
            };
            target.role_logits.push(role_logits);
            target.role_labels.push(row.y[token] as usize);
            target.role_ids.push(sample_id.clone());
            target.type_logits.push(type_logits);
            target.type_labels.push(row.t[token] as usize);
            target.type_ids.push(sample_id);
        }
    }
    let input = json!({
        "alpha": 0.05,
        "weights_sha256": weights_sha256,
        "role_temperature_logits": values.temperature.role_logits,
        "role_temperature_labels": values.temperature.role_labels,
        "role_temperature_sample_ids": values.temperature.role_ids,
        "role_conformal_logits": values.conformal.role_logits,
        "role_conformal_labels": values.conformal.role_labels,
        "role_conformal_sample_ids": values.conformal.role_ids,
        "vtype_temperature_logits": values.temperature.type_logits,
        "vtype_temperature_labels": values.temperature.type_labels,
        "vtype_temperature_sample_ids": values.temperature.type_ids,
        "vtype_conformal_logits": values.conformal.type_logits,
        "vtype_conformal_labels": values.conformal.type_labels,
        "vtype_conformal_sample_ids": values.conformal.type_ids,
    });
    offline::fit_calibration(&input).map(Some)
}

#[derive(Default)]
struct CalibrationRows {
    temperature: CalibrationSubset,
    conformal: CalibrationSubset,
}

#[derive(Default)]
struct CalibrationSubset {
    role_logits: Vec<Vec<f64>>,
    role_labels: Vec<usize>,
    role_ids: Vec<String>,
    type_logits: Vec<Vec<f64>>,
    type_labels: Vec<usize>,
    type_ids: Vec<String>,
}

fn sha256(path: &Path) -> Result<String, String> {
    let bytes =
        fs::read(path).map_err(|error| format!("cannot hash {}: {error}", path.display()))?;
    Ok(format!("{:x}", Sha256::digest(bytes)))
}

fn write_new(path: &Path, value: &Value) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|error| {
            format!(
                "cannot create {} without replacing it: {error}",
                path.display()
            )
        })?;
    file.write_all(&bytes)
        .and_then(|_| file.write_all(b"\n"))
        .map_err(|error| format!("cannot write {}: {error}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fits_calibration_on_two_disjoint_documents() {
        let device = Device::flex().autodiff();
        device.seed(1);
        let model = RoleNet::new(&device, 8, 1, 2, 4);
        let rows = vec![window("sample-a", "doc-a"), window("sample-b", "doc-b")];
        let fitted = fit_calibration(
            &model,
            &rows,
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            &device,
        )
        .unwrap()
        .unwrap();
        assert_eq!(
            fitted["weights_sha256"],
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        );
        assert!(fitted["role"]["temperature"].as_f64().unwrap() > 0.0);
        assert!(fitted["vtype"]["temperature"].as_f64().unwrap() > 0.0);
        assert!(
            fit_calibration(
                &model,
                &rows[..1],
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                &device,
            )
            .unwrap()
            .is_none()
        );
    }

    fn window(sample_id: &str, document_id: &str) -> Window {
        Window {
            sample_id: sample_id.to_owned(),
            document_id: document_id.to_owned(),
            w: vec![2],
            s: vec![1],
            b: vec![[0, 0, 10, 10]],
            r: vec![[5, 0]],
            h: vec![[0, 0, 0]],
            pad: vec![false],
            y: vec![0],
            t: vec![0],
        }
    }
}
