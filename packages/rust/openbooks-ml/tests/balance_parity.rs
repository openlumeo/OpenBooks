#[path = "../src/balance.rs"]
mod balance;

use balance::{AmountRole, BalanceError, BalanceRow, resolve_unique_chain};
use serde_json::{Value, json};

const FIXTURE: &str = include_str!("fixtures/chain_parity.json");
const SHOWN_MISMATCHES: usize = 3;

fn role_from_name(name: &str) -> AmountRole {
    match name {
        "debit" => AmountRole::Debit,
        "credit" => AmountRole::Credit,
        "balance" => AmountRole::Balance,
        other => panic!("unknown role name in fixture: {other}"),
    }
}

fn role_name(role: AmountRole) -> &'static str {
    match role {
        AmountRole::Debit => "debit",
        AmountRole::Credit => "credit",
        AmountRole::Balance => "balance",
    }
}

fn minor_units(value: &Value) -> i128 {
    i128::from(value.as_i64().expect("minor units are integers"))
}

fn optional_minor_units(value: &Value) -> Option<i128> {
    if value.is_null() {
        None
    } else {
        Some(minor_units(value))
    }
}

fn build_row(row: &Value) -> BalanceRow {
    let values = row["values"]
        .as_array()
        .expect("row values array")
        .iter()
        .map(minor_units)
        .collect();
    let allowed = row["allowed"]
        .as_array()
        .expect("row allowed array")
        .iter()
        .map(|roles| {
            roles
                .as_array()
                .expect("value role array")
                .iter()
                .map(|name| role_from_name(name.as_str().expect("role name string")))
                .collect()
        })
        .collect();
    BalanceRow { values, allowed }
}

fn outcome_json(result: Result<Vec<Vec<AmountRole>>, BalanceError>) -> Value {
    match result {
        Ok(rows) => json!({
            "ok": rows
                .iter()
                .map(|row| row.iter().map(|role| role_name(*role)).collect::<Vec<_>>())
                .collect::<Vec<_>>()
        }),
        Err(BalanceError::NoUniqueChain) => json!({"refused": true}),
        Err(BalanceError::InvalidRow) => json!({"invalid": true}),
    }
}

#[test]
fn rust_resolver_matches_fixture_outcome_for_every_case() {
    let document: Value = serde_json::from_str(FIXTURE).expect("fixture is valid JSON");
    let cases = document["cases"].as_array().expect("cases array");

    let mut mismatches: Vec<(usize, Value)> = Vec::new();
    for (index, case) in cases.iter().enumerate() {
        let rows: Vec<BalanceRow> = case["rows"]
            .as_array()
            .expect("case rows array")
            .iter()
            .map(build_row)
            .collect();
        let actual = outcome_json(resolve_unique_chain(
            &rows,
            optional_minor_units(&case["opening"]),
            optional_minor_units(&case["closing"]),
        ));
        if actual != case["rust"] {
            mismatches.push((index, actual));
        }
    }

    if !mismatches.is_empty() {
        let indexes: Vec<usize> = mismatches
            .iter()
            .take(SHOWN_MISMATCHES)
            .map(|(index, _)| *index)
            .collect();
        let details: Vec<String> = mismatches
            .iter()
            .take(SHOWN_MISMATCHES)
            .map(|(index, actual)| {
                let case = &cases[*index];
                format!(
                    "case {index} ({id}): rows={rows} opening={opening} closing={closing}\n  python={python}\n  rust expected={expected}\n  rust actual={actual}",
                    id = case["id"],
                    rows = case["rows"],
                    opening = case["opening"],
                    closing = case["closing"],
                    python = case["python"],
                    expected = case["rust"],
                )
            })
            .collect();
        panic!(
            "{} of {} fixture cases mismatch; first indexes {:?}\n{}",
            mismatches.len(),
            cases.len(),
            indexes,
            details.join("\n")
        );
    }
}
