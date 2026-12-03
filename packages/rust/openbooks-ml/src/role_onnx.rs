use std::fmt::Display;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use ort::environment::Environment;
use ort::session::{Session, SessionOutputs};
use ort::value::{Outlet, Tensor, TensorElementType, ValueType};
use pyo3::exceptions::{PyRuntimeError, PyValueError};
use pyo3::prelude::*;
use sha2::{Digest, Sha256};

static RUNTIME: Mutex<Option<(PathBuf, Environment)>> = Mutex::new(None);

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
            let environment = load_runtime(&runtime_path)?;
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
}

fn load_runtime(path: &Path) -> PyResult<Environment> {
    if !path.is_absolute() || !path.is_file() {
        return Err(PyValueError::new_err(
            "ONNX Runtime library must be an explicit absolute file path",
        ));
    }
    let path = path.canonicalize().map_err(runtime_error)?;
    let mut runtime = RUNTIME.lock().map_err(runtime_error)?;
    if let Some((current_path, environment)) = runtime.as_ref() {
        if current_path != &path {
            return Err(PyValueError::new_err(
                "ONNX Runtime library cannot change within a process",
            ));
        }
        return Ok(environment.clone());
    }
    let environment = ort::init_from(&path)
        .map_err(runtime_error)?
        .build()
        .map_err(runtime_error)?;
    *runtime = Some((path, environment.clone()));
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
