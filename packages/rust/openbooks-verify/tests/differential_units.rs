use openbooks_verify::{csvread, dates, money, Failure};
use rust_decimal::Decimal;
use serde_json::{json, Value};
use std::str::FromStr;

const FIXTURE: &str = include_str!("fixtures/unit.json");
const CASES_PER_GROUP: usize = 300;
const MAX_REPORTED: usize = 20;
const CLIP: usize = 240;

enum Expected<'a> {
    Value(&'a Value),
    Refusal(&'a str),
}

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("tests/fixtures/unit.json parses as JSON")
}

fn cases<'a>(doc: &'a Value, name: &str) -> &'a [Value] {
    let list = doc[name]
        .as_array()
        .unwrap_or_else(|| panic!("fixture group {name} is missing"));
    assert_eq!(
        list.len(),
        CASES_PER_GROUP,
        "fixture group {name} case count"
    );
    list
}

fn expected(case: &Value) -> Expected<'_> {
    match (case.get("result"), case.get("refusal")) {
        (Some(value), _) => Expected::Value(value),
        (None, Some(code)) => Expected::Refusal(code.as_str().expect("refusal code is a string")),
        (None, None) => panic!("fixture case has neither result nor refusal: {case}"),
    }
}

fn text<'a>(input: &'a Value, key: &str) -> &'a str {
    input[key]
        .as_str()
        .unwrap_or_else(|| panic!("input field {key} is not a string"))
}

fn flag(input: &Value, key: &str) -> bool {
    input[key]
        .as_bool()
        .unwrap_or_else(|| panic!("input field {key} is not a bool"))
}

fn clip(s: String) -> String {
    if s.chars().count() <= CLIP {
        return s;
    }
    let head: String = s.chars().take(CLIP).collect();
    format!("{head}...")
}

fn describe(failure: &Failure) -> String {
    match failure {
        Failure::Refused(refusal) => format!("refusal {}", refusal.code.as_str()),
        Failure::NotPorted(what) => format!("not ported ({what})"),
    }
}

fn judge<T: std::fmt::Debug>(
    case: &Value,
    actual: Result<T, Failure>,
    same: impl Fn(&Value, &T) -> bool,
) -> Option<String> {
    let input = clip(case["input"].to_string());
    match (expected(case), actual) {
        (Expected::Value(want), Ok(got)) if same(want, &got) => None,
        (Expected::Value(want), Ok(got)) => Some(format!(
            "input {input}: expected value {want}, got {}",
            clip(format!("{got:?}"))
        )),
        (Expected::Value(want), Err(failure)) => Some(format!(
            "input {input}: expected value {want}, got {}",
            describe(&failure)
        )),
        (Expected::Refusal(code), Err(Failure::Refused(refusal)))
            if refusal.code.as_str() == code =>
        {
            None
        }
        (Expected::Refusal(code), Err(failure)) => Some(format!(
            "input {input}: expected refusal {code}, got {}",
            describe(&failure)
        )),
        (Expected::Refusal(code), Ok(got)) => Some(format!(
            "input {input}: expected refusal {code}, got value {}",
            clip(format!("{got:?}"))
        )),
    }
}

fn decimal_matches(want: &Value, got: &Decimal) -> bool {
    want.as_str()
        .and_then(|s| Decimal::from_str(s).ok())
        .is_some_and(|w| w.normalize() == got.normalize())
}

fn string_matches<S: AsRef<str>>(want: &Value, got: &S) -> bool {
    want.as_str() == Some(got.as_ref())
}

fn rows_match(want: &Value, got: &Vec<Vec<String>>) -> bool {
    *want == json!(got)
}

fn assert_no_mismatches(group: &str, mismatches: &[String]) {
    let shown: Vec<&str> = mismatches
        .iter()
        .take(MAX_REPORTED)
        .map(String::as_str)
        .collect();
    assert!(
        mismatches.is_empty(),
        "{group}: {} of {CASES_PER_GROUP} cases differ from the python oracle; first {}:\n{}",
        mismatches.len(),
        shown.len(),
        shown.join("\n")
    );
}

#[test]
fn to_dec_matches_python_oracle() {
    let doc = fixture();
    let mismatches: Vec<String> = cases(&doc, "to_dec")
        .iter()
        .filter_map(|case| {
            let input = &case["input"];
            let actual = money::to_dec(
                text(input, "raw"),
                "x",
                flag(input, "blank_zero"),
                flag(input, "dr_cr"),
            );
            judge(case, actual, decimal_matches)
        })
        .collect();
    assert_no_mismatches("to_dec", &mismatches);
}

#[test]
fn fmt_matches_python_oracle() {
    let doc = fixture();
    let mismatches: Vec<String> = cases(&doc, "fmt")
        .iter()
        .filter_map(|case| {
            let input = &case["input"];
            let value = Decimal::from_str(text(input, "value")).expect("fixture decimal parses");
            let actual = money::fmt(value, text(input, "currency"));
            judge(case, actual, string_matches)
        })
        .collect();
    assert_no_mismatches("fmt", &mismatches);
}

#[test]
fn to_date_matches_python_oracle() {
    let doc = fixture();
    let mismatches: Vec<String> = cases(&doc, "to_date")
        .iter()
        .filter_map(|case| {
            let input = &case["input"];
            let actual = dates::to_date(text(input, "raw"), "row", text(input, "order"));
            judge(case, actual, string_matches)
        })
        .collect();
    assert_no_mismatches("to_date", &mismatches);
}

#[test]
fn date_order_matches_python_oracle() {
    let doc = fixture();
    let mismatches: Vec<String> = cases(&doc, "date_order")
        .iter()
        .filter_map(|case| {
            let input = &case["input"];
            let raws: Vec<&str> = input["raws"]
                .as_array()
                .expect("raws is an array")
                .iter()
                .map(|raw| raw.as_str().expect("raw is a string"))
                .collect();
            let forced = input["forced"].as_str();
            let actual = dates::resolve_date_order(&raws, forced, "dates");
            judge(case, actual, string_matches)
        })
        .collect();
    assert_no_mismatches("date_order", &mismatches);
}

#[test]
fn read_rows_matches_python_oracle() {
    let doc = fixture();
    let mismatches: Vec<String> = cases(&doc, "read_rows")
        .iter()
        .filter_map(|case| {
            let input = &case["input"];
            let delimiter = text(input, "delimiter")
                .chars()
                .next()
                .expect("delimiter is one character");
            let actual = csvread::read_rows(text(input, "text"), delimiter);
            judge(case, actual, rows_match)
        })
        .collect();
    assert_no_mismatches("read_rows", &mismatches);
}
