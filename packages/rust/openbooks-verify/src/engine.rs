use serde_json::{json, Map, Value};

use crate::layout::{BANK_CSV, BANK_CSV_SIGNED};
use crate::process::{process_bytes, Params, MAX_BYTES, SCHEMA_VERSION};

const PROOF_NAME: &str = "doctor-proof.csv";
const PROOF_CSV: &str = "Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n\
01/01/2026,Opening balance,,,1000.00\n\
02/01/2026,Salary,,500.00,1500.00\n\
03/01/2026,Rent,200.50,,1299.50\n";
const PROOF_CURRENCY: &str = "INR";
const PROOF_DATE_ORDER: &str = "dmy";

struct Check {
    id: &'static str,
    status: &'static str,
    detail: String,
    fix: Option<&'static str>,
}

impl Check {
    fn to_json(&self) -> Value {
        let mut item = Map::new();
        item.insert("id".into(), json!(self.id));
        item.insert("status".into(), json!(self.status));
        item.insert("detail".into(), json!(self.detail));
        if let Some(fix) = self.fix {
            item.insert("fix".into(), json!(fix));
        }
        Value::Object(item)
    }
}

pub fn engine_info() -> Value {
    json!({
        "name": "openbooks-verify",
        "version": env!("CARGO_PKG_VERSION"),
        "schema_version": SCHEMA_VERSION,
        "layout_api": 1,
        "python": "",
        "layouts": [BANK_CSV, BANK_CSV_SIGNED],
        "known_layouts": [
            {"id": BANK_CSV, "distribution": "native"},
            {"id": BANK_CSV_SIGNED, "distribution": "native"},
        ],
        "frontends": [],
        "linker": false,
        "max_local_file_bytes": MAX_BYTES,
    })
}

pub fn doctor() -> Value {
    let checks = [
        Check {
            id: "engine.version",
            status: "pass",
            detail: format!("openbooks-verify {}", env!("CARGO_PKG_VERSION")),
            fix: None,
        },
        Check {
            id: "engine.schema",
            status: "pass",
            detail: format!("schema {SCHEMA_VERSION}"),
            fix: None,
        },
        Check {
            id: "engine.layouts",
            status: "pass",
            detail: format!("layouts {BANK_CSV}, {BANK_CSV_SIGNED}"),
            fix: None,
        },
        proof_check(),
    ];
    let mut summary = Map::new();
    for status in ["pass", "warn", "fail", "skip"] {
        let count = checks.iter().filter(|c| c.status == status).count();
        summary.insert(status.into(), json!(count));
    }
    let failed = checks.iter().any(|c| c.status == "fail");
    json!({
        "schema": "openbooks.doctor.v1",
        "ok": !failed,
        "summary": summary,
        "checks": checks.iter().map(Check::to_json).collect::<Vec<_>>(),
    })
}

fn proof_check() -> Check {
    let params = Params {
        currency: Some(PROOF_CURRENCY.to_owned()),
        date_order: Some(PROOF_DATE_ORDER.to_owned()),
        ..Params::default()
    };
    match process_bytes(PROOF_NAME, PROOF_CSV.as_bytes(), &params) {
        Ok(doc) if doc.get("status").and_then(Value::as_str) == Some("ok") => Check {
            id: "engine.proof",
            status: "pass",
            detail: "a known balanced statement verifies".to_owned(),
            fix: None,
        },
        Ok(doc) => {
            let code = doc
                .pointer("/error/code")
                .and_then(Value::as_str)
                .unwrap_or("unknown");
            Check {
                id: "engine.proof",
                status: "fail",
                detail: format!("the known statement was refused with {code}"),
                fix: Some("reinstall openbooks-verify and rerun doctor"),
            }
        }
        Err(failure) => Check {
            id: "engine.proof",
            status: "fail",
            detail: format!("the known statement could not run: {failure}"),
            fix: Some("reinstall openbooks-verify and rerun doctor"),
        },
    }
}
