use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;

#[cfg(feature = "onnx")]
mod balance;
pub mod cache;
#[cfg(feature = "onnx")]
mod role_features;
#[cfg(feature = "onnx")]
mod role_onnx;

#[pyfunction]
fn row_features(boxes: Vec<[i32; 4]>, money: Vec<bool>) -> PyResult<Vec<[i32; 2]>> {
    if boxes.len() != money.len() || boxes.iter().flatten().any(|x| !(0..=1000).contains(x)) {
        return Err(PyValueError::new_err(
            "expected one normalized box per money flag",
        ));
    }

    let mut features = vec![[5, 0]; boxes.len()];
    let center = |i: usize| (boxes[i][1] + boxes[i][3]) as f64 / 2.0;
    let mut amounts: Vec<_> = (0..boxes.len()).filter(|&i| money[i]).collect();
    amounts.sort_by_key(|&i| boxes[i][1] + boxes[i][3]);

    let mut rest = amounts.as_mut_slice();
    while let Some((&first, remaining)) = rest.split_first() {
        let mut count = 1;
        let mut center_sum = center(first);
        for &i in remaining {
            let height = (boxes[i][3] - boxes[i][1]).max(4) as f64;
            let next_center = center(i);
            if (next_center - center_sum / count as f64).abs() > 0.6 * height {
                break;
            }
            count += 1;
            center_sum += next_center;
        }

        let (row, remaining) = rest.split_at_mut(count);
        row.sort_by_key(|&i| -boxes[i][2]);
        for (rank, &i) in row.iter().enumerate() {
            features[i] = [rank.min(4) as i32, count.min(6) as i32];
        }
        rest = remaining;
    }
    Ok(features)
}

#[pymodule]
fn _openbooks_ml(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_function(wrap_pyfunction!(row_features, module)?)?;
    #[cfg(feature = "onnx")]
    module.add_class::<role_onnx::RoleOnnx>()?;
    Ok(())
}
