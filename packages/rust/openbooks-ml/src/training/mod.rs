pub mod model;

use serde_json::Value;
use std::collections::BTreeSet;

#[derive(Clone)]
pub struct Window {
    pub sample_id: String,
    pub document_id: String,
    pub w: Vec<i64>,
    pub s: Vec<i64>,
    pub b: Vec<[i64; 4]>,
    pub r: Vec<[i64; 2]>,
    pub h: Vec<[i64; 3]>,
    pub pad: Vec<bool>,
    pub y: Vec<i64>,
    pub t: Vec<i64>,
}

pub struct Dataset {
    pub train: Vec<Window>,
    pub validation: Vec<Window>,
    pub calibration: Vec<Window>,
}

pub fn load_dataset(value: &Value) -> Result<Dataset, String> {
    if value.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("unsupported training dataset version".into());
    }
    let train = windows(value, "train")?;
    let validation = windows(value, "validation")?;
    let calibration = windows(value, "calibration")?;
    let mut samples = BTreeSet::new();
    for rows in [&train, &validation, &calibration] {
        for row in rows {
            if !samples.insert(row.sample_id.as_str()) {
                return Err(format!(
                    "duplicate sample_id across splits: {}",
                    row.sample_id
                ));
            }
        }
    }
    let train_docs: BTreeSet<_> = train.iter().map(|row| row.document_id.as_str()).collect();
    let validation_docs: BTreeSet<_> = validation
        .iter()
        .map(|row| row.document_id.as_str())
        .collect();
    let calibration_docs: BTreeSet<_> = calibration
        .iter()
        .map(|row| row.document_id.as_str())
        .collect();
    if train_docs
        .iter()
        .any(|doc| validation_docs.contains(doc) || calibration_docs.contains(doc))
        || validation_docs
            .iter()
            .any(|doc| calibration_docs.contains(doc))
    {
        return Err("train, validation, and calibration documents must be disjoint".into());
    }
    Ok(Dataset {
        train,
        validation,
        calibration,
    })
}

fn windows(value: &Value, key: &str) -> Result<Vec<Window>, String> {
    let rows = value
        .get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{key} must be an array"))?;
    if rows.is_empty() {
        return Err(format!("{key} must not be empty"));
    }
    rows.iter()
        .enumerate()
        .map(|(index, row)| parse_window(row, &format!("{key}[{index}]")))
        .collect()
}

fn parse_window(row: &Value, name: &str) -> Result<Window, String> {
    let sample_id = id(row, "sample_id", name)?;
    let document_id = id(row, "document_id", name)?;
    let w = ints(row, "w", name)?;
    let s = ints(row, "s", name)?;
    let b = matrix::<4>(row, "b", name)?;
    let r = matrix::<2>(row, "R", name)?;
    let h = matrix::<3>(row, "H", name)?;
    let y = ints(row, "y", name)?;
    let t = ints(row, "t", name)?;
    let pad: Vec<bool> = row
        .get("pad")
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{name}.pad must be an array"))?
        .iter()
        .map(|v| {
            v.as_bool()
                .ok_or_else(|| format!("{name}.pad entries must be booleans"))
        })
        .collect::<Result<_, _>>()?;
    let n = w.len();
    if n == 0
        || n > 512
        || [
            s.len(),
            b.len(),
            r.len(),
            h.len(),
            pad.len(),
            y.len(),
            t.len(),
        ]
        .iter()
        .any(|&len| len != n)
    {
        return Err(format!("{name} has inconsistent or invalid window lengths"));
    }
    if w.iter().any(|&v| !(0..16_384).contains(&v))
        || h.iter().flatten().any(|&v| !(0..16_384).contains(&v))
        || s.iter().any(|&v| !(0..512).contains(&v))
        || b.iter().flatten().any(|&v| !(0..=1000).contains(&v))
        || r.iter()
            .any(|v| !(0..=5).contains(&v[0]) || !(0..=6).contains(&v[1]))
        || b.iter().any(|v| v[0] > v[2] || v[1] > v[3])
    {
        return Err(format!("{name} contains an out-of-range feature or label"));
    }
    for i in 0..n {
        if pad[i] {
            if w[i] != 0
                || s[i] != 0
                || b[i] != [0; 4]
                || h[i] != [0; 3]
                || r[i] != [5, 0]
                || y[i] != -100
                || t[i] != -100
            {
                return Err(format!(
                    "{name} padded tokens must use zero features and ignored labels"
                ));
            }
        } else if !(2..16_384).contains(&w[i])
            || !(1..512).contains(&s[i])
            || !(0..6).contains(&y[i])
            || !(0..4).contains(&t[i])
        {
            return Err(format!("{name} contains an invalid non-padding token"));
        }
    }
    if pad.iter().all(|&is_padding| is_padding) {
        return Err(format!("{name} has no trainable tokens"));
    }
    Ok(Window {
        sample_id,
        document_id,
        w,
        s,
        b,
        r,
        h,
        pad,
        y,
        t,
    })
}

fn id(row: &Value, key: &str, name: &str) -> Result<String, String> {
    row.get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| format!("{name}.{key} must be a non-empty string"))
}

fn ints(row: &Value, key: &str, name: &str) -> Result<Vec<i64>, String> {
    row.get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{name}.{key} must be an array"))?
        .iter()
        .map(|v| {
            v.as_i64()
                .ok_or_else(|| format!("{name}.{key} values must be integers"))
        })
        .collect()
}

fn matrix<const N: usize>(row: &Value, key: &str, name: &str) -> Result<Vec<[i64; N]>, String> {
    let data = row
        .get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{name}.{key} must be an array"))?;
    data.iter()
        .map(|v| {
            let values = v
                .as_array()
                .ok_or_else(|| format!("{name}.{key} rows must be arrays"))?;
            if values.len() != N {
                return Err(format!("{name}.{key} rows must have {N} values"));
            }
            let mut result = [0; N];
            for (i, value) in values.iter().enumerate() {
                result[i] = value
                    .as_i64()
                    .ok_or_else(|| format!("{name}.{key} values must be integers"))?;
            }
            Ok(result)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn window(sample: &str, document: &str) -> Value {
        json!({
            "sample_id": sample, "document_id": document,
            "w": [2], "s": [1], "b": [[0,0,1,1]], "R": [[5,0]],
            "H": [[0,0,0]], "pad": [false], "y": [0], "t": [0]
        })
    }

    #[test]
    fn accepts_multiple_windows_per_document_but_rejects_split_leakage() {
        let dataset = json!({
            "version": 1,
            "train": [window("tr1", "train-doc"), window("tr2", "train-doc")],
            "validation": [window("val1", "validation-doc")],
            "calibration": [window("cal1", "calibration-doc")]
        });
        assert!(load_dataset(&dataset).is_ok());
        let mut leaked = dataset;
        leaked["validation"][0]["document_id"] = json!("train-doc");
        assert!(
            load_dataset(&leaked)
                .err()
                .unwrap()
                .contains("must be disjoint")
        );
    }
}
