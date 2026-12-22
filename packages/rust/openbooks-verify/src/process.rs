use std::fs;
use std::path::Path;

use rust_decimal::Decimal;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::bank::{parse_bank, Statement};
use crate::error::{refuse, Code, Failure};
use crate::gates::{coverage, require_balance, run_gate};
use crate::layout::{detect, BANK_CSV, BANK_CSV_SIGNED};
use crate::money::money;

pub const SCHEMA_VERSION: &str = "openbooks.v1";
pub const MAX_BYTES: u64 = 2 * 1024 * 1024 * 1024;
pub const MAX_TEXT_BYTES: u64 = 64 * 1024 * 1024;
const TEXT_EXT: &[&str] = &[".csv", ".ofx", ".qfx", ".sta", ".mt940", ".txt", ".xml"];
const DOC_EXT: &[&str] = &[".pdf", ".png", ".jpg", ".jpeg"];

#[derive(Debug, Clone, Default)]
pub struct Params {
    pub currency: Option<String>,
    pub opening: Option<Decimal>,
    pub account: Option<String>,
    pub allow_derived_opening: bool,
    pub date_order: Option<String>,
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

pub fn refused_doc(code: Code, message: &str, sha: &str) -> Value {
    json!({
        "schema_version": SCHEMA_VERSION,
        "status": "refused",
        "data": null,
        "error": {"code": code.as_str(), "message": message, "file_sha256": sha},
    })
}

fn check_input(name: &str, size: u64) -> Result<(), Failure> {
    let ext = extension(name);
    let allowed =
        TEXT_EXT.contains(&ext.as_str()) || DOC_EXT.contains(&ext.as_str()) || ext == ".xlsx";
    if !allowed {
        return Err(refuse(
            Code::UnsupportedInput,
            format!("file type {ext:?} is not supported"),
        ));
    }
    if size > MAX_BYTES {
        return Err(refuse(
            Code::UnsupportedInput,
            format!("file is over the {} GB limit", MAX_BYTES >> 30),
        ));
    }
    if TEXT_EXT.contains(&ext.as_str()) && size > MAX_TEXT_BYTES {
        return Err(refuse(
            Code::UnsupportedInput,
            "text file is over the 64 MB limit",
        ));
    }
    Ok(())
}

fn extension(name: &str) -> String {
    match name.rfind('.') {
        Some(i) if i > 0 => name[i..].to_lowercase(),
        _ => String::new(),
    }
}

fn read_text(bytes: &[u8]) -> Result<String, Failure> {
    if (bytes.len() as u64) > MAX_TEXT_BYTES {
        return Err(refuse(
            Code::UnsupportedInput,
            "text file is over the 64 MB limit",
        ));
    }
    if bytes.contains(&0) {
        return Err(refuse(Code::UnsupportedInput, "binary content"));
    }
    let text = match std::str::from_utf8(bytes) {
        Ok(s) => s.strip_prefix('\u{feff}').unwrap_or(s).to_owned(),
        Err(_) => decode_cp1252(bytes)?,
    };
    Ok(text.replace("\r\n", "\n").replace('\r', "\n"))
}

fn decode_cp1252(bytes: &[u8]) -> Result<String, Failure> {
    const HIGH: [char; 32] = [
        '\u{20ac}', '\u{81}', '\u{201a}', '\u{192}', '\u{201e}', '\u{2026}', '\u{2020}',
        '\u{2021}', '\u{2c6}', '\u{2030}', '\u{160}', '\u{2039}', '\u{152}', '\u{8d}', '\u{17d}',
        '\u{8f}', '\u{90}', '\u{2018}', '\u{2019}', '\u{201c}', '\u{201d}', '\u{2022}', '\u{2013}',
        '\u{2014}', '\u{2dc}', '\u{2122}', '\u{161}', '\u{203a}', '\u{153}', '\u{9d}', '\u{17e}',
        '\u{178}',
    ];
    let mut out = String::with_capacity(bytes.len());
    for &b in bytes {
        let c = match b {
            0x80..=0x9f => {
                let mapped = HIGH[(b - 0x80) as usize];
                if matches!(b, 0x81 | 0x8d | 0x8f | 0x90 | 0x9d) {
                    return Err(refuse(
                        Code::UnsupportedInput,
                        "text is neither UTF-8 nor cp1252",
                    ));
                }
                mapped
            }
            _ => char::from(b),
        };
        out.push(c);
    }
    Ok(out)
}

fn money_array(value: Decimal, currency: &str) -> Result<Value, Failure> {
    money(value, currency)
}

fn data_document(statement: &Statement) -> Result<Value, Failure> {
    let cur = statement.currency.as_str();
    let batch = json!({
        "id": "batch-1",
        "kind": "statement",
        "account_id": "acct-1",
        "currency": cur,
        "period_start": statement.period_start,
        "period_end": statement.period_end,
        "opening": money_array(statement.opening, cur)?,
        "closing": money_array(statement.closing, cur)?,
        "opening_derived": statement.opening_derived,
        "opening_provenance": statement.opening_provenance.as_str(),
    });
    let mut transactions = Vec::with_capacity(statement.txns.len());
    for t in &statement.txns {
        transactions.push(json!({
            "id": t.id,
            "batch_id": "batch-1",
            "account_id": "acct-1",
            "date": t.date,
            "direction": if t.credit { "credit" } else { "debit" },
            "amount": money_array(t.amount, cur)?,
            "balance_after": money_array(t.balance_after, cur)?,
            "description": t.description,
            "reference": t.reference,
        }));
    }
    Ok(json!({
        "accounts": [{"id": "acct-1", "number": statement.account_number, "currency": cur}],
        "parties": [],
        "batches": [batch],
        "transactions": transactions,
        "claims": [],
    }))
}

pub fn process(path: &Path, params: &Params) -> Result<Value, Failure> {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let bytes = fs::read(path)
        .map_err(|e| refuse(Code::UnsupportedInput, format!("cannot read file: {e}")))?;
    process_bytes(&name, &bytes, params)
}

pub fn process_bytes(name: &str, bytes: &[u8], params: &Params) -> Result<Value, Failure> {
    let sha = sha256_hex(bytes);
    match run(name, bytes, params, &sha) {
        Ok(doc) => Ok(doc),
        Err(Failure::Refused(r)) => Ok(refused_doc(r.code, &r.message, &sha)),
        Err(other) => Err(other),
    }
}

fn evidence_document(statement: &Statement) -> Value {
    let mut evidence = Map::new();
    if let Some((row, raw)) = &statement.printed_opening {
        evidence.insert(
            "batch-1.opening".into(),
            json!({
                "page": null, "bbox": null, "row": row, "raw_text": raw,
                "method": "parser", "provenance": "SOURCE_OBSERVED"
            }),
        );
    }
    for t in &statement.txns {
        let cells = [
            ("date", &t.raw.date),
            ("amount", &t.raw.amount),
            ("balance_after", &t.raw.balance),
        ];
        for (field, raw_text) in cells {
            evidence.insert(
                format!("{}.{field}", t.id),
                json!({
                    "page": null,
                    "bbox": null,
                    "row": t.row,
                    "raw_text": raw_text,
                    "method": "parser",
                    "provenance": "SOURCE_OBSERVED",
                }),
            );
        }
    }
    Value::Object(evidence)
}

fn run(name: &str, bytes: &[u8], params: &Params, sha: &str) -> Result<Value, Failure> {
    check_input(name, bytes.len() as u64)?;
    let ext = extension(name);
    if !TEXT_EXT.contains(&ext.as_str()) {
        return Err(Failure::NotPorted(format!("{ext} inputs")));
    }
    let text = read_text(bytes)?;
    let detected = detect(&text)?;
    let layout = detected.layout;
    if layout != BANK_CSV && layout != BANK_CSV_SIGNED {
        return Err(Failure::NotPorted(format!("layout {layout}")));
    }
    let statement = parse_bank(
        &detected.rows,
        detected.header.index,
        &detected.header.names,
        layout,
        params,
    )?;
    let assertions = run_gate(&statement)?;
    let verification = require_balance(&statement, &assertions)?;
    let data = data_document(&statement)?;
    let cov = coverage(&statement);
    let file = json!({
        "sha256": sha,
        "name": name,
        "detected_format": detected.format,
        "layout_version": layout,
        "method": "parser",
    });
    let mut doc = Map::new();
    doc.insert("schema_version".into(), json!(SCHEMA_VERSION));
    doc.insert("status".into(), json!("ok"));
    doc.insert("file".into(), file);
    doc.insert("data".into(), data);
    doc.insert("evidence".into(), evidence_document(&statement));
    doc.insert("assertions".into(), assertions.to_json());
    doc.insert("verification".into(), json!(verification));
    doc.insert("coverage".into(), cov.to_json());
    Ok(Value::Object(doc))
}

pub fn dump(doc: &Value) -> String {
    match serde_json::to_string_pretty(doc) {
        Ok(s) => s + "\n",
        Err(_) => "{}\n".to_owned(),
    }
}
