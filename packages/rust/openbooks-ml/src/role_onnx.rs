use std::fmt::Display;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use ort::environment::{Environment, GlobalThreadPoolOptions};
use ort::session::{Session, SessionOutputs};
use ort::value::{Outlet, Tensor, TensorElementType, ValueType};
use pyo3::exceptions::{PyRuntimeError, PyValueError};
use pyo3::prelude::*;
use sha2::{Digest, Sha256};

use crate::balance::{AmountRole, BalanceError, BalanceRow, resolve_unique_chain};

use crate::role_features::{Word, calibrate, windows};

static RUNTIME: Mutex<Option<(PathBuf, usize, Environment)>> = Mutex::new(None);

#[derive(FromPyObject)]
#[pyo3(from_item_all)]
struct RoleWindow {
    word_ids: Vec<i64>,
    shape_ids: Vec<i64>,
    boxes: Vec<[i64; 4]>,
    padding: Vec<bool>,
    row_features: Vec<[i64; 2]>,
    header_ids: Vec<[i64; 3]>,
}

impl RoleWindow {
    fn validate(&self) -> PyResult<usize> {
        let tokens = self.word_ids.len();
        let lengths = [
            self.shape_ids.len(),
            self.boxes.len(),
            self.padding.len(),
            self.row_features.len(),
            self.header_ids.len(),
        ];
        if !(2..=512).contains(&tokens)
            || lengths.iter().any(|&len| len != tokens)
            || self.padding.iter().all(|&pad| pad)
        {
            return Err(PyValueError::new_err(
                "RoleNet requires 2–512 matching token inputs with at least one unmasked token",
            ));
        }
        if self
            .word_ids
            .iter()
            .chain(self.header_ids.iter().flatten())
            .any(|v| !(0..16384).contains(v))
            || self.shape_ids.iter().any(|v| !(0..512).contains(v))
            || self.boxes.iter().flatten().any(|v| !(0..=1000).contains(v))
            || self
                .row_features
                .iter()
                .any(|[rank, count]| !(0..=5).contains(rank) || !(0..=6).contains(count))
        {
            return Err(PyValueError::new_err("RoleNet feature index out of range"));
        }
        Ok(tokens)
    }
}

type RoleLogits = (Vec<[f32; 6]>, Vec<[f32; 4]>);

#[pyclass(frozen, module = "openbooks.statements._openbooks_ml")]
pub(crate) struct RoleOnnx {
    session: Mutex<Session>,
}

#[pymethods]
impl RoleOnnx {
    #[new]
    fn new(
        py: Python<'_>,
        runtime_path: PathBuf,
        model_path: PathBuf,
        model_sha256: String,
        weights_sha256: String,
        calibration_sha256: String,
        threads: usize,
    ) -> PyResult<Self> {
        if threads == 0
            || [&model_sha256, &weights_sha256, &calibration_sha256]
                .iter()
                .any(|h| {
                    h.len() != 64
                        || !h
                            .bytes()
                            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
                })
        {
            return Err(PyValueError::new_err(
                "invalid RoleNet digests or thread count",
            ));
        }
        py.allow_threads(move || {
            let bytes = std::fs::read(model_path).map_err(runtime_error)?;
            if format!("{:x}", Sha256::digest(&bytes)) != model_sha256 {
                return Err(PyValueError::new_err(
                    "RoleNet ONNX artifact digest mismatch",
                ));
            }
            let environment = load_runtime(&runtime_path, threads)?;
            let session = Session::builder(&environment)
                .and_then(|builder| builder.with_intra_threads(threads).map_err(Into::into))
                .and_then(|mut builder| builder.commit_from_memory(&bytes))
                .map_err(runtime_error)?;
            check_contract(&session, &weights_sha256, &calibration_sha256)?;
            Ok(Self {
                session: Mutex::new(session),
            })
        })
    }

    fn logits(&self, py: Python<'_>, window: RoleWindow) -> PyResult<RoleLogits> {
        let tokens = window.validate()?;
        py.allow_threads(move || {
            let word = Tensor::from_array(([1, tokens], window.word_ids)).map_err(runtime_error)?;
            let shape = Tensor::from_array(([1, tokens], window.shape_ids)).map_err(runtime_error)?;
            let boxes = Tensor::from_array(([1, tokens, 4], window.boxes.into_flattened())).map_err(runtime_error)?;
            let padding = Tensor::from_array(([1, tokens], window.padding)).map_err(runtime_error)?;
            let rows = Tensor::from_array(([1, tokens, 2], window.row_features.into_flattened())).map_err(runtime_error)?;
            let headers = Tensor::from_array(([1, tokens, 3], window.header_ids.into_flattened())).map_err(runtime_error)?;
            let mut session = self.session.lock().map_err(runtime_error)?;
            let outputs = session.run(ort::inputs! {"W" => word, "S" => shape, "X" => boxes, "pad" => padding, "R" => rows, "H" => headers}).map_err(runtime_error)?;
            Ok((logits(&outputs, "role_logits", tokens)?, logits(&outputs, "type_logits", tokens)?))
        })
    }

    fn predict_words(
        &self,
        py: Python<'_>,
        words: Vec<Word>,
        role_temperature: f64,
        role_qhat: f64,
        type_temperature: f64,
        type_qhat: f64,
    ) -> PyResult<Vec<(usize, usize, Vec<usize>, usize, Vec<usize>)>> {
        if words.is_empty() {
            return Ok(Vec::new());
        }
        py.allow_threads(move || {
            let prepared = windows(&words)?;
            let mut predictions = Vec::with_capacity(words.len());
            let mut session = self.session.lock().map_err(runtime_error)?;
            for mut window in prepared {
                let tokens = window.words.len();
                let padded = tokens == 1;
                if padded {
                    window.word_ids.push(0);
                    window.shape_ids.push(0);
                    window.boxes.push([0; 4]);
                    window.row_features.push([5, 0]);
                    window.header_ids.push([0; 3]);
                }
                let size = if padded { 2 } else { tokens };
                let word = Tensor::from_array(([1, size], window.word_ids)).map_err(runtime_error)?;
                let shape = Tensor::from_array(([1, size], window.shape_ids)).map_err(runtime_error)?;
                let boxes = Tensor::from_array(([1, size, 4], window.boxes.into_iter().flatten().collect::<Vec<_>>())).map_err(runtime_error)?;
                let padding = Tensor::from_array(([1, size], (0..size).map(|i| padded && i == 1).collect::<Vec<_>>())).map_err(runtime_error)?;
                let rows = Tensor::from_array(([1, size, 2], window.row_features.into_iter().flatten().collect::<Vec<_>>())).map_err(runtime_error)?;
                let headers = Tensor::from_array(([1, size, 3], window.header_ids.into_iter().flatten().collect::<Vec<_>>())).map_err(runtime_error)?;
                let output = session.run(ort::inputs! {"W" => word, "S" => shape, "X" => boxes, "pad" => padding, "R" => rows, "H" => headers}).map_err(runtime_error)?;
                let role_logits = logits::<6>(&output, "role_logits", size)?;
                let type_logits = logits::<4>(&output, "type_logits", size)?;
                let role = calibrate(&role_logits[..tokens], role_temperature, role_qhat)?;
                let value_type = calibrate(&type_logits[..tokens], type_temperature, type_qhat)?;
                predictions.extend(window.words.into_iter().zip(role).zip(value_type).map(|((index, (best_role, role_set)), (best_type, type_set))| {
                    (index, best_role, role_set, best_type, type_set)
                }));
            }
            predictions.sort_by_key(|p| p.0);
            Ok(predictions)
        })
    }

    #[pyo3(signature = (rows, opening=None, closing=None))]
    fn resolve_chain(
        &self,
        rows: Vec<(Vec<i128>, Vec<Vec<u8>>)>,
        opening: Option<i128>,
        closing: Option<i128>,
    ) -> PyResult<Option<Vec<Vec<usize>>>> {
        let mut input = Vec::with_capacity(rows.len());
        for (values, roles) in rows {
            let allowed = roles
                .into_iter()
                .map(|set| {
                    set.into_iter()
                        .map(|role| match role {
                            3 => Ok(AmountRole::Debit),
                            4 => Ok(AmountRole::Credit),
                            5 => Ok(AmountRole::Balance),
                            _ => Err(PyValueError::new_err("invalid amount role index")),
                        })
                        .collect::<PyResult<Vec<_>>>()
                })
                .collect::<PyResult<Vec<_>>>()?;
            input.push(BalanceRow { values, allowed });
        }
        match resolve_unique_chain(&input, opening, closing) {
            Ok(assignments) => Ok(Some(
                assignments
                    .into_iter()
                    .map(|row| {
                        row.into_iter()
                            .map(|role| match role {
                                AmountRole::Debit => 3_usize,
                                AmountRole::Credit => 4_usize,
                                AmountRole::Balance => 5_usize,
                            })
                            .collect()
                    })
                    .collect(),
            )),
            Err(BalanceError::NoUniqueChain) => Ok(None),
            Err(BalanceError::InvalidRow) => Err(PyValueError::new_err(
                "invalid amount row for balance resolution",
            )),
        }
    }
}

fn load_runtime(path: &Path, threads: usize) -> PyResult<Environment> {
    if !path.is_absolute() || !path.is_file() {
        return Err(PyValueError::new_err(
            "ONNX Runtime library must be an explicit absolute file path",
        ));
    }
    let path = path.canonicalize().map_err(runtime_error)?;
    let mut runtime = RUNTIME.lock().map_err(runtime_error)?;
    if let Some((current_path, current_threads, environment)) = runtime.as_ref() {
        if current_path != &path || current_threads != &threads {
            return Err(PyValueError::new_err(
                "ONNX Runtime library and thread count cannot change within a process",
            ));
        }
        return Ok(environment.clone());
    }
    let builder = ort::init_from(&path).map_err(runtime_error)?;
    let thread_pool = GlobalThreadPoolOptions::default()
        .with_intra_threads(threads)
        .map_err(runtime_error)?;
    let environment = builder
        .with_global_thread_pool(thread_pool)
        .build()
        .map_err(runtime_error)?;
    *runtime = Some((path, threads, environment.clone()));
    Ok(environment)
}

fn check_contract(
    session: &Session,
    weights_sha256: &str,
    calibration_sha256: &str,
) -> PyResult<()> {
    use TensorElementType::{Bool, Float32, Int64};

    let metadata = session.metadata().map_err(runtime_error)?;
    if metadata.custom("weights_sha256").as_deref() != Some(weights_sha256)
        || metadata.custom("calibration_sha256").as_deref() != Some(calibration_sha256)
    {
        return Err(PyValueError::new_err(
            "RoleNet weights or calibration identity mismatch",
        ));
    }
    let inputs: [(&str, TensorElementType, &[i64]); 6] = [
        ("W", Int64, &[1, -1]),
        ("S", Int64, &[1, -1]),
        ("X", Int64, &[1, -1, 4]),
        ("pad", Bool, &[1, -1]),
        ("R", Int64, &[1, -1, 2]),
        ("H", Int64, &[1, -1, 3]),
    ];
    let outputs: [(&str, TensorElementType, &[i64]); 2] = [
        ("role_logits", Float32, &[1, -1, 6]),
        ("type_logits", Float32, &[1, -1, 4]),
    ];
    for (actual, expected) in [
        (session.inputs(), &inputs[..]),
        (session.outputs(), &outputs[..]),
    ] {
        if actual.len() != expected.len() || !expected.iter().all(|&(name, dtype, shape)| {
            actual.iter().find(|o| o.name() == name).is_some_and(|outlet: &Outlet| {
                matches!(outlet.dtype(), ValueType::Tensor { ty, shape: s, .. } if *ty == dtype && &s[..] == shape)
            })
        }) {
            return Err(PyValueError::new_err("ONNX graph does not match the dynamic RoleNet signature"));
        }
    }
    Ok(())
}

fn logits<const N: usize>(
    outputs: &SessionOutputs<'_>,
    name: &str,
    tokens: usize,
) -> PyResult<Vec<[f32; N]>> {
    let output = outputs
        .get(name)
        .ok_or_else(|| PyRuntimeError::new_err("missing RoleNet output"))?;
    let (shape, values) = output.try_extract_tensor::<f32>().map_err(runtime_error)?;
    if shape[..] != [1, tokens as i64, N as i64] || values.iter().any(|v| !v.is_finite()) {
        return Err(PyRuntimeError::new_err(
            "invalid RoleNet output shape or non-finite scores",
        ));
    }
    Ok(values.as_chunks::<N>().0.to_vec())
}

fn runtime_error(error: impl Display) -> PyErr {
    PyRuntimeError::new_err(format!("Rust RoleNet runtime: {error}"))
}
