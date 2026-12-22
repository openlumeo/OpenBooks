use serde_json::{Value, json};
use std::collections::BTreeSet;

const ROLES: [&str; 6] = ["other", "date", "desc", "debit", "credit", "balance"];
const VTYPES: [&str; 4] = ["text", "date", "money", "code"];
const AMOUNTS: [usize; 3] = [3, 4, 5];

#[derive(Clone, Copy)]
struct Calibration {
    temperature: f64,
    qhat: f64,
}

pub fn evaluate(input: &Value) -> Result<Value, String> {
    let role_cal = calibration(input, "role_calibration")?;
    let type_cal = calibration(input, "type_calibration")?;
    let role_logits = matrix(input, "role_logits", ROLES.len())?;
    let type_logits = matrix(input, "type_logits", VTYPES.len())?;
    let role_labels = labels(input, "role_labels", ROLES.len())?;
    let type_labels = labels(input, "type_labels", VTYPES.len())?;
    let n = role_labels.len();
    if n == 0 || role_logits.len() != n || type_logits.len() != n || type_labels.len() != n {
        return Err("logit and label row counts must match and be non-empty".into());
    }
    let rp = probabilities(&role_logits, role_cal.temperature)?;
    let tp = probabilities(&type_logits, type_cal.temperature)?;
    let role_sets = prediction_sets(&rp, role_cal.qhat);
    let type_sets = prediction_sets(&tp, type_cal.qhat);
    let role_pred: Vec<_> = rp.iter().map(|row| argmax(row)).collect();
    let type_pred: Vec<_> = tp.iter().map(|row| argmax(row)).collect();
    let committed: Vec<_> = role_sets
        .iter()
        .map(|set| (set.len() == 1).then_some(set[0]))
        .collect();
    let money: Vec<_> = role_labels
        .iter()
        .map(|&label| AMOUNTS.contains(&label))
        .collect();
    let covered: Vec<_> = role_labels
        .iter()
        .zip(&role_sets)
        .map(|(&label, set)| set.contains(&label))
        .collect();
    let wrong: Vec<_> = money
        .iter()
        .zip(&committed)
        .zip(&role_labels)
        .map(|((&is_money, &prediction), &label)| {
            is_money && prediction.is_some_and(|p| p != label)
        })
        .collect();
    let amount_count = money.iter().filter(|&&x| x).count();
    if amount_count == 0 || type_labels.is_empty() {
        return Err("evaluation split has no amount tokens".into());
    }
    let mut by_role = serde_json::Map::new();
    for (id, role) in ROLES.iter().enumerate() {
        let support = role_labels.iter().filter(|&&y| y == id).count();
        let role_covered = role_labels
            .iter()
            .zip(&covered)
            .filter(|(y, c)| **y == id && **c)
            .count();
        let singleton = role_labels
            .iter()
            .zip(&committed)
            .filter(|(y, p)| **y == id && p.is_some())
            .count();
        let predicted = committed.iter().filter(|&&p| p == Some(id)).count();
        let correct = role_labels
            .iter()
            .zip(&committed)
            .filter(|(y, p)| **y == id && **p == Some(id))
            .count();
        by_role.insert(
            (*role).into(),
            json!({
                "tokens": support,
                "covered": role_covered,
                "singletons_on_true_role": singleton,
                "predicted_singletons": predicted,
                "correct_singletons": correct,
            }),
        );
    }
    let singleton_count = committed.iter().filter(|p| p.is_some()).count();
    let amount_singleton_count = money
        .iter()
        .zip(&committed)
        .filter(|(m, p)| **m && p.is_some())
        .count();
    let predicted_amount = committed
        .iter()
        .filter(|p| p.is_some_and(|id| AMOUNTS.contains(&id)))
        .count();
    let predicted_amount_wrong = role_labels
        .iter()
        .zip(&committed)
        .filter(|(y, p)| p.is_some_and(|id| AMOUNTS.contains(&id)) && **y != p.unwrap())
        .count();
    let non_amount_as_amount = money
        .iter()
        .zip(&committed)
        .filter(|(m, p)| !**m && p.is_some_and(|id| AMOUNTS.contains(&id)))
        .count();
    let role_coverage = covered.iter().filter(|&&x| x).count() as f64 / n as f64;
    let amount_covered = money
        .iter()
        .zip(&covered)
        .filter(|(m, c)| **m && **c)
        .count();
    let amount_singleton_wrong = wrong.iter().filter(|&&x| x).count();
    let type_coverage = type_labels
        .iter()
        .zip(&type_sets)
        .filter(|(y, s)| s.contains(y))
        .count() as f64
        / n as f64;
    let type_singletons = type_sets.iter().filter(|s| s.len() == 1).count();
    let accuracy = role_pred
        .iter()
        .zip(&role_labels)
        .filter(|(p, y)| **p == **y)
        .count() as f64
        / n as f64;
    let amount_accuracy = role_pred
        .iter()
        .zip(&role_labels)
        .zip(&money)
        .filter(|((p, y), m)| **m && **p == **y)
        .count() as f64
        / amount_count as f64;
    let type_accuracy = type_pred
        .iter()
        .zip(&type_labels)
        .filter(|(p, y)| **p == **y)
        .count() as f64
        / n as f64;
    let amount_abstain = (amount_count - amount_singleton_count) as f64 / amount_count as f64;
    let metrics = json!({
        "tokens": n,
        "role_accuracy": rounded(accuracy),
        "amount_tokens": amount_count,
        "amount_role_accuracy": rounded(amount_accuracy),
        "type_accuracy": rounded(type_accuracy),
        "type_coverage": rounded(type_coverage),
        "type_singleton_rate": rounded(type_singletons as f64 / n as f64),
        "role_ece_after_temperature": rounded(ece(&rp, &role_labels)),
        "role_coverage": rounded(role_coverage),
        "role_singleton_rate": rounded(singleton_count as f64 / n as f64),
        "amount_singleton_rate": rounded(amount_singleton_count as f64 / amount_count as f64),
        "amount_singleton_wrong": amount_singleton_wrong,
        "amount_abstain_rate": rounded(amount_abstain),
        "amount_role_coverage": rounded(amount_covered as f64 / amount_count as f64),
        "predicted_amount_singletons": predicted_amount,
        "predicted_amount_singletons_wrong": predicted_amount_wrong,
        "non_amount_predicted_as_amount": non_amount_as_amount,
        "by_role": by_role,
    });
    let mut output = metrics;
    if let Some(fingerprint) = input.get("split_sha256") {
        if !fingerprint.as_str().is_some_and(valid_sha256) {
            return Err("split_sha256 must be a 64-character lowercase hexadecimal digest".into());
        }
        output["split_sha256"] = fingerprint.clone();
    }
    Ok(output)
}

pub fn fit_calibration(input: &Value) -> Result<Value, String> {
    let alpha = input
        .get("alpha")
        .and_then(Value::as_f64)
        .filter(|x| x.is_finite() && 0.0 < *x && *x < 1.0)
        .ok_or("alpha must be finite and in (0,1)")?;
    let weights_sha256 = input
        .get("weights_sha256")
        .and_then(Value::as_str)
        .filter(|value| valid_sha256(value))
        .ok_or("weights_sha256 must be a 64-character lowercase hexadecimal digest")?;
    let role = fit_head(input, "role", ROLES.len(), alpha)?;
    let vtype = fit_head(input, "vtype", VTYPES.len(), alpha)?;
    Ok(json!({"weights_sha256": weights_sha256, "role": role, "vtype": vtype}))
}

fn fit_head(input: &Value, head: &str, classes: usize, alpha: f64) -> Result<Value, String> {
    let calibration_logits = matrix(input, &format!("{head}_temperature_logits"), classes)?;
    let calibration_labels = labels(input, &format!("{head}_temperature_labels"), classes)?;
    let conformal_logits = matrix(input, &format!("{head}_conformal_logits"), classes)?;
    let conformal_labels = labels(input, &format!("{head}_conformal_labels"), classes)?;
    let temperature_ids = sample_ids(
        input,
        &format!("{head}_temperature_sample_ids"),
        calibration_logits.len(),
    )?;
    let conformal_ids = sample_ids(
        input,
        &format!("{head}_conformal_sample_ids"),
        conformal_logits.len(),
    )?;
    if calibration_logits.is_empty()
        || conformal_logits.is_empty()
        || calibration_logits.len() != calibration_labels.len()
        || conformal_logits.len() != conformal_labels.len()
    {
        return Err(format!(
            "{head} calibration data must be non-empty and aligned"
        ));
    }
    if temperature_ids.iter().any(|id| conformal_ids.contains(id)) {
        return Err(format!("{head} temperature and conformal samples overlap"));
    }
    let temperature = fit_temperature(&calibration_logits, &calibration_labels)?;
    let mut scores: Vec<f64> = conformal_logits
        .iter()
        .zip(conformal_labels)
        .map(|(row, label)| {
            let probabilities = probabilities(std::slice::from_ref(row), temperature)?;
            Ok(1.0 - probabilities[0][label])
        })
        .collect::<Result<_, String>>()?;
    scores.sort_by(f64::total_cmp);
    let rank = (((scores.len() + 1) as f64) * (1.0 - alpha)).ceil() as usize;
    let qhat = scores.get(rank.saturating_sub(1)).copied();
    Ok(json!({"temperature": temperature, "qhat": qhat, "alpha": alpha}))
}

fn fit_temperature(logits: &[Vec<f64>], labels: &[usize]) -> Result<f64, String> {
    let score = |log_temperature: f64| nll(logits, labels, log_temperature.exp());
    let (mut left, mut right) = (-3.0, 3.0);
    let ratio = (5.0_f64.sqrt() - 1.0) / 2.0;
    let mut x1 = right - ratio * (right - left);
    let mut x2 = left + ratio * (right - left);
    let mut f1 = score(x1)?;
    let mut f2 = score(x2)?;
    for _ in 0..96 {
        if f1 <= f2 {
            right = x2;
            x2 = x1;
            f2 = f1;
            x1 = right - ratio * (right - left);
            f1 = score(x1)?;
        } else {
            left = x1;
            x1 = x2;
            f1 = f2;
            x2 = left + ratio * (right - left);
            f2 = score(x2)?;
        }
    }
    let temperature = ((left + right) / 2.0).exp();
    temperature
        .is_finite()
        .then_some(temperature)
        .ok_or_else(|| "temperature fit produced a non-finite result".into())
}

fn nll(logits: &[Vec<f64>], labels: &[usize], temperature: f64) -> Result<f64, String> {
    let loss = logits
        .iter()
        .zip(labels)
        .map(|(row, &label)| {
            let max = row.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            let sum: f64 = row.iter().map(|x| ((x - max) / temperature).exp()).sum();
            ((max - row[label]) / temperature) + sum.ln()
        })
        .sum::<f64>()
        / labels.len() as f64;
    loss.is_finite()
        .then_some(loss)
        .ok_or_else(|| "temperature fit objective is not finite".into())
}

fn sample_ids(input: &Value, key: &str, rows: usize) -> Result<Vec<String>, String> {
    let values = input
        .get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{key} must be an array of unique non-empty strings"))?;
    if values.len() != rows {
        return Err(format!("{key} must match its logits row count"));
    }
    let ids: Vec<String> = values
        .iter()
        .map(|value| {
            value
                .as_str()
                .filter(|id| !id.is_empty())
                .map(str::to_owned)
                .ok_or_else(|| format!("{key} must contain non-empty strings"))
        })
        .collect::<Result<_, _>>()?;
    if ids.iter().collect::<BTreeSet<_>>().len() != ids.len() {
        return Err(format!("{key} contains duplicate sample IDs"));
    }
    Ok(ids)
}

pub fn gate_candidate(candidate: &Value, baseline: &Value) -> Result<Vec<String>, String> {
    let candidate = candidate
        .get("int8_shipped")
        .ok_or("candidate has no int8_shipped metrics")?;
    let baseline = baseline
        .get("int8_shipped")
        .ok_or("baseline has no int8_shipped metrics")?;
    validate_gate_metrics(candidate, "candidate")?;
    validate_gate_metrics(baseline, "baseline")?;
    let mut failures = Vec::new();
    for split in ["test", "shifted"] {
        let cand = candidate
            .get(split)
            .ok_or_else(|| format!("candidate missing {split}"))?;
        let base = baseline
            .get(split)
            .ok_or_else(|| format!("baseline missing {split}"))?;
        for key in ["tokens", "amount_tokens", "split_sha256"] {
            if cand.get(key) != base.get(key) {
                failures.push(format!("{split} {key} differs from baseline"));
            }
        }
        for key in [
            "amount_singleton_wrong",
            "predicted_amount_singletons_wrong",
            "non_amount_predicted_as_amount",
        ] {
            let c = number(cand, key)?;
            let b = number(base, key)?;
            if c > b {
                failures.push(format!("{split} {key} increased"));
            }
        }
        let candidate_roles = cand
            .get("by_role")
            .and_then(Value::as_object)
            .ok_or("candidate metrics missing by_role")?;
        let baseline_roles = base
            .get("by_role")
            .and_then(Value::as_object)
            .ok_or("baseline metrics missing by_role")?;
        if candidate_roles.keys().collect::<Vec<_>>() != baseline_roles.keys().collect::<Vec<_>>() {
            failures.push(format!("{split} role labels differ from baseline"));
        }
        for role in ROLES {
            let c_counts = candidate_roles
                .get(role)
                .ok_or_else(|| format!("{split} missing {role} counts"))?;
            let b_counts = baseline_roles
                .get(role)
                .ok_or_else(|| format!("baseline {split} missing {role} counts"))?;
            if number(c_counts, "tokens")? != number(b_counts, "tokens")? {
                failures.push(format!("{split} {role} support differs from baseline"));
            }
        }
        let c_coverage = metric(cand, "role_coverage")?;
        let _ = metric(base, "role_coverage")?;
        if split == "shifted" && c_coverage < 0.98 {
            failures.push(format!("shifted role coverage {c_coverage:.4} < 0.9800"));
        }
        if split == "test"
            && metric(cand, "amount_role_accuracy")? < metric(base, "amount_role_accuracy")? - 0.005
        {
            failures.push("test amount role accuracy dropped by more than 0.005".into());
        }
        for role in ["debit", "credit"] {
            let c_counts = candidate_roles
                .get(role)
                .ok_or_else(|| format!("{split} missing {role} counts"))?;
            let b_counts = baseline_roles
                .get(role)
                .ok_or_else(|| format!("baseline {split} missing {role} counts"))?;
            let labeled = number(c_counts, "tokens")?;
            let correct = number(c_counts, "correct_singletons")?;
            let base_correct = number(b_counts, "correct_singletons")?;
            let minimum = (((labeled as f64) * 0.01).ceil() as u64).max(base_correct);
            if correct < minimum {
                failures.push(format!(
                    "{split} {role} correct commitments {correct} < {minimum}"
                ));
            }
        }
    }
    Ok(failures)
}

fn calibration(input: &Value, key: &str) -> Result<Calibration, String> {
    let value = input.get(key).ok_or_else(|| format!("missing {key}"))?;
    let temperature = finite(value, "temperature")?;
    let alpha = finite(value, "alpha")?;
    let qhat = match value.get("qhat") {
        Some(Value::Null) => f64::INFINITY,
        Some(q) => q
            .as_f64()
            .filter(|x| x.is_finite())
            .ok_or_else(|| format!("{key}.qhat must be null or finite"))?,
        None => return Err(format!("{key} missing qhat")),
    };
    if temperature <= 0.0
        || !(0.0..1.0).contains(&alpha)
        || !(qhat.is_infinite() || (0.0..=1.0).contains(&qhat))
    {
        return Err(format!("invalid {key} values"));
    }
    Ok(Calibration { temperature, qhat })
}

fn matrix(input: &Value, key: &str, width: usize) -> Result<Vec<Vec<f64>>, String> {
    let rows = input
        .get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{key} must be an array"))?;
    rows.iter()
        .map(|row| {
            let values = row
                .as_array()
                .ok_or_else(|| format!("{key} rows must be arrays"))?;
            if values.len() != width {
                return Err(format!("{key} rows must have {width} scores"));
            }
            values
                .iter()
                .map(|value| {
                    value
                        .as_f64()
                        .filter(|x| x.is_finite())
                        .ok_or_else(|| format!("{key} values must be finite numbers"))
                })
                .collect()
        })
        .collect()
}

fn labels(input: &Value, key: &str, classes: usize) -> Result<Vec<usize>, String> {
    input
        .get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| format!("{key} must be an array"))?
        .iter()
        .map(|v| {
            v.as_u64()
                .filter(|&n| n < classes as u64)
                .map(|n| n as usize)
                .ok_or_else(|| format!("{key} labels must be integers in 0..{classes}"))
        })
        .collect()
}

fn probabilities(logits: &[Vec<f64>], temperature: f64) -> Result<Vec<Vec<f64>>, String> {
    logits
        .iter()
        .map(|row| {
            let max = row.iter().copied().fold(f64::NEG_INFINITY, f64::max);
            let exp: Vec<_> = row
                .iter()
                .map(|x| ((x - max) / temperature).exp())
                .collect();
            let sum: f64 = exp.iter().sum();
            if !sum.is_finite() || sum <= 0.0 {
                return Err("invalid probability normalization".into());
            }
            Ok(exp.iter().map(|x| x / sum).collect())
        })
        .collect()
}

fn prediction_sets(probabilities: &[Vec<f64>], qhat: f64) -> Vec<Vec<usize>> {
    probabilities
        .iter()
        .map(|row| {
            row.iter()
                .enumerate()
                .filter_map(|(i, p)| (1.0 - p <= qhat).then_some(i))
                .collect()
        })
        .collect()
}

fn argmax(row: &[f64]) -> usize {
    row.iter()
        .enumerate()
        .skip(1)
        .fold(
            (0, row[0]),
            |best, (i, &p)| if p > best.1 { (i, p) } else { best },
        )
        .0
}

fn ece(probabilities: &[Vec<f64>], labels: &[usize]) -> f64 {
    let mut error = 0.0;
    for bin in 0..15 {
        let low = bin as f64 / 15.0;
        let high = (bin + 1) as f64 / 15.0;
        let selected: Vec<_> = probabilities
            .iter()
            .zip(labels)
            .filter_map(|(row, &label)| {
                let confidence = row.iter().copied().fold(0.0, f64::max);
                (confidence > low && confidence <= high)
                    .then_some((confidence, argmax(row) == label))
            })
            .collect();
        if !selected.is_empty() {
            let accuracy = selected.iter().filter(|(_, correct)| *correct).count() as f64
                / selected.len() as f64;
            let confidence = selected.iter().map(|(p, _)| p).sum::<f64>() / selected.len() as f64;
            error += selected.len() as f64 / labels.len() as f64 * (accuracy - confidence).abs();
        }
    }
    error
}

fn finite(value: &Value, key: &str) -> Result<f64, String> {
    value
        .get(key)
        .and_then(Value::as_f64)
        .filter(|x| x.is_finite())
        .ok_or_else(|| format!("{key} must be finite"))
}

fn number(value: &Value, key: &str) -> Result<u64, String> {
    value
        .get(key)
        .and_then(Value::as_u64)
        .ok_or_else(|| format!("{key} must be a non-negative integer"))
}

fn metric(value: &Value, key: &str) -> Result<f64, String> {
    value
        .get(key)
        .and_then(Value::as_f64)
        .filter(|x| x.is_finite() && (0.0..=1.0).contains(x))
        .ok_or_else(|| format!("{key} must be a finite metric in [0,1]"))
}

fn rounded(value: f64) -> f64 {
    (value * 10_000.0).round() / 10_000.0
}

fn valid_sha256(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn validate_gate_metrics(metrics: &Value, label: &str) -> Result<(), String> {
    for split in ["test", "shifted"] {
        let row = metrics
            .get(split)
            .ok_or_else(|| format!("{label} missing {split}"))?;
        for key in [
            "role_coverage",
            "amount_role_accuracy",
            "amount_abstain_rate",
        ] {
            metric(row, key)?;
        }
        let n = number(row, "tokens")?;
        let amount = number(row, "amount_tokens")?;
        let wrong = number(row, "amount_singleton_wrong")?;
        if amount == 0 || amount > n || wrong > amount {
            return Err(format!("{label} invalid {split} token counts"));
        }
        if !row
            .get("split_sha256")
            .and_then(Value::as_str)
            .is_some_and(valid_sha256)
        {
            return Err(format!("{label} invalid {split} split hash"));
        }
        let roles = row
            .get("by_role")
            .and_then(Value::as_object)
            .ok_or_else(|| format!("{label} invalid {split}.by_role"))?;
        if roles.len() != ROLES.len() || ROLES.iter().any(|role| !roles.contains_key(*role)) {
            return Err(format!("{label} invalid {split}.by_role labels"));
        }
        let mut support_sum = 0_u64;
        let mut amount_support = 0_u64;
        let mut actual_singletons = 0_u64;
        let mut amount_actual_singletons = 0_u64;
        let mut predicted_singletons = 0_u64;
        let mut amount_correct = 0_u64;
        let mut amount_predicted = 0_u64;
        for (id, role) in ROLES.iter().enumerate() {
            let counts = roles
                .get(*role)
                .ok_or_else(|| format!("{label} missing {split}.{role}"))?;
            let tokens = number(counts, "tokens")?;
            let covered = number(counts, "covered")?;
            let actual = number(counts, "singletons_on_true_role")?;
            let predicted = number(counts, "predicted_singletons")?;
            let correct = number(counts, "correct_singletons")?;
            if correct > actual.min(covered).min(predicted)
                || covered.max(actual) > tokens
                || tokens > n
                || predicted > n
            {
                return Err(format!("{label} inconsistent {split}.{role} counts"));
            }
            support_sum += tokens;
            actual_singletons += actual;
            predicted_singletons += predicted;
            if AMOUNTS.contains(&id) {
                amount_support += tokens;
                amount_actual_singletons += actual;
                amount_correct += correct;
                amount_predicted += predicted;
            }
        }
        let false_amounts = number(row, "predicted_amount_singletons_wrong")?;
        let non_amount_predictions = number(row, "non_amount_predicted_as_amount")?;
        let expected_false_amounts = amount_predicted
            .checked_sub(amount_correct)
            .ok_or_else(|| format!("{label} invalid {split} amount commitment counts"))?;
        let expected_wrong = amount_actual_singletons
            .checked_sub(amount_correct)
            .ok_or_else(|| format!("{label} invalid {split} amount commitment counts"))?;
        let amount_without_correct_other = amount_predicted
            .checked_sub(amount_correct)
            .and_then(|count| count.checked_sub(non_amount_predictions));
        if support_sum != n
            || amount_support != amount
            || predicted_singletons != actual_singletons
            || false_amounts != expected_false_amounts
            || wrong != expected_wrong
            || amount_without_correct_other.is_none_or(|count| count > wrong)
            || non_amount_predictions > n - amount
            || (metric(row, "amount_abstain_rate")?
                - (amount - amount_actual_singletons) as f64 / amount as f64)
                .abs()
                > 0.000050001
        {
            return Err(format!("{label} inconsistent {split} summary counts"));
        }
        for role in ["debit", "credit"] {
            if number(&roles[role], "tokens")? == 0 {
                return Err(format!("{label} {split}.{role} has no support"));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn logits() -> Value {
        let cal = json!({"temperature": 1.0, "qhat": 0.2, "alpha": 0.05});
        json!({
            "role_calibration": cal,
            "type_calibration": cal,
            "role_logits": [
                [0,0,0,20,0,0], [0,0,0,0,20,0], [20,0,0,0,0,0],
                [0,20,0,0,0,0], [0,0,20,0,0,0], [0,0,0,0,0,20]
            ],
            "type_logits": [
                [0,0,20,0], [0,0,20,0], [20,0,0,0],
                [0,20,0,0], [20,0,0,0], [0,0,20,0]
            ],
            "role_labels": [3,4,0,1,2,5],
            "type_labels": [2,2,0,1,0,2],
            "split_sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        })
    }

    #[test]
    fn heldout_eval_reports_per_class_metrics_and_calibration() {
        let report = evaluate(&logits()).unwrap();
        assert_eq!(report["role_accuracy"], 1.0);
        assert_eq!(report["amount_role_accuracy"], 1.0);
        assert_eq!(report["by_role"]["debit"]["correct_singletons"], 1);
        assert_eq!(report["by_role"]["credit"]["tokens"], 1);
        assert_eq!(report["amount_singleton_wrong"], 0);
        assert_eq!(report["split_sha256"], "a".repeat(64));
    }

    #[test]
    fn evaluation_rejects_invalid_calibration_and_shapes() {
        let mut input = logits();
        input["role_calibration"]["temperature"] = json!(0.0);
        assert!(evaluate(&input).unwrap_err().contains("invalid"));
        let mut input = logits();
        input["role_logits"][0] = json!([1, 2]);
        assert!(evaluate(&input).unwrap_err().contains("must have 6 scores"));
    }

    #[test]
    fn promotion_gate_requires_matching_splits_and_no_more_wrong_amounts() {
        let metrics = evaluate(&logits()).unwrap();
        let clean = json!({"int8_shipped": {"test": metrics, "shifted": metrics}});
        assert!(gate_candidate(&clean, &clean).unwrap().is_empty());
        let mut candidate = clean.clone();
        candidate["int8_shipped"]["test"]["by_role"]["date"]["predicted_singletons"] = json!(0);
        candidate["int8_shipped"]["test"]["by_role"]["date"]["correct_singletons"] = json!(0);
        candidate["int8_shipped"]["test"]["by_role"]["debit"]["predicted_singletons"] = json!(2);
        candidate["int8_shipped"]["test"]["predicted_amount_singletons"] = json!(4);
        candidate["int8_shipped"]["test"]["predicted_amount_singletons_wrong"] = json!(1);
        candidate["int8_shipped"]["test"]["non_amount_predicted_as_amount"] = json!(1);
        let failures = gate_candidate(&candidate, &clean).unwrap();
        assert!(
            failures
                .iter()
                .any(|failure| failure.contains("non_amount_predicted_as_amount increased"))
        );
        let mut other_split = clean.clone();
        other_split["int8_shipped"]["shifted"]["split_sha256"] = json!("b".repeat(64));
        assert!(
            gate_candidate(&other_split, &clean)
                .unwrap()
                .iter()
                .any(|f| f.contains("split_sha256 differs"))
        );
    }

    #[test]
    fn promotion_gate_rejects_unknown_role_metrics() {
        let metrics = evaluate(&logits()).unwrap();
        let clean = json!({"int8_shipped": {"test": metrics, "shifted": metrics}});
        let mut extra_role = clean.clone();
        extra_role["int8_shipped"]["test"]["by_role"]["surprise"] = json!({"tokens": 0});
        assert!(gate_candidate(&extra_role, &clean)
            .unwrap_err()
            .contains("by_role labels"));
    }

    #[test]
    fn fitting_uses_disjoint_temperature_and_conformal_sets() {
        let input = json!({
            "alpha": 0.05,
            "weights_sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            "role_temperature_logits": [[4,0,0,0,0,0],[0,4,0,0,0,0]],
            "role_temperature_labels": [0,1],
            "role_temperature_sample_ids": ["r1", "r2"],
            "role_conformal_logits": [[4,0,0,0,0,0]],
            "role_conformal_labels": [0],
            "role_conformal_sample_ids": ["r3"],
            "vtype_temperature_logits": [[4,0,0,0],[0,4,0,0]],
            "vtype_temperature_labels": [0,1],
            "vtype_temperature_sample_ids": ["t1", "t2"],
            "vtype_conformal_logits": [[4,0,0,0]],
            "vtype_conformal_labels": [0],
            "vtype_conformal_sample_ids": ["t3"]
        });
        let first = fit_calibration(&input).unwrap();
        let second = fit_calibration(&input).unwrap();
        assert_eq!(first, second);
        assert!(first["role"]["temperature"].as_f64().unwrap() > 0.0);
        assert!(first["role"]["qhat"].is_null());
        let mut invalid = input;
        invalid["alpha"] = json!(1.0);
        assert!(fit_calibration(&invalid).is_err());

        let mut overlap = json!({
            "alpha": 0.05,
            "weights_sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            "role_temperature_logits": [[4,0,0,0,0,0]],
            "role_temperature_labels": [0],
            "role_temperature_sample_ids": ["same"],
            "role_conformal_logits": [[4,0,0,0,0,0]],
            "role_conformal_labels": [0],
            "role_conformal_sample_ids": ["same"],
            "vtype_temperature_logits": [[4,0,0,0]],
            "vtype_temperature_labels": [0],
            "vtype_temperature_sample_ids": ["v1"],
            "vtype_conformal_logits": [[4,0,0,0]],
            "vtype_conformal_labels": [0],
            "vtype_conformal_sample_ids": ["v2"]
        });
        assert!(fit_calibration(&overlap).unwrap_err().contains("overlap"));
        overlap["role_conformal_sample_ids"] = json!(["different"]);
        overlap["role_temperature_logits"][0] = json!([1e308, 0, 0, 0, 0, -1e308]);
        overlap["role_temperature_labels"][0] = json!(5);
        assert!(fit_calibration(&overlap).unwrap_err().contains("objective"));
    }
}
