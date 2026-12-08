use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;

#[cfg(feature = "onnx")]
mod role_onnx;
#[path = "row_features.rs"]
mod row_geometry;

#[pyfunction]
fn row_features(boxes: Vec<[i32; 4]>, money: Vec<bool>) -> PyResult<Vec<[i32; 2]>> {
    row_geometry::calculate(&boxes, &money)
        .ok_or_else(|| PyValueError::new_err("expected one normalized box per money flag"))
}

#[pymodule]
fn _openbooks_ml(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_function(wrap_pyfunction!(row_features, module)?)?;
    #[cfg(feature = "onnx")]
    module.add_class::<role_onnx::RoleOnnx>()?;
    Ok(())
}
