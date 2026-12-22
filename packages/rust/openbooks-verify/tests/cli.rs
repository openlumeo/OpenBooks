use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::Value;
use sha2::{Digest, Sha256};

const BALANCED: &str = "Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n01/01/2026,Opening balance,,,1000.00\n02/01/2026,Salary,,500.00,1500.00\n03/01/2026,Rent,200.50,,1299.50\n";
const TAMPERED: &str = "Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n01/01/2026,Opening balance,,,1000.00\n02/01/2026,Salary,,500.00,1500.00\n03/01/2026,Rent,200.50,,1299.51\n";
const PDF_STUB: &[u8] = b"%PDF-1.4\n";

fn binary() -> Command {
    Command::new(env!("CARGO_BIN_EXE_openbooks-verify"))
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn stdout_text(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

fn stderr_text(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

struct Scratch(PathBuf);

impl Scratch {
    fn new(tag: &str) -> Self {
        let dir =
            std::env::temp_dir().join(format!("openbooks-verify-cli-{}-{tag}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create scratch directory");
        Scratch(dir)
    }

    fn file(&self, name: &str, bytes: &[u8]) -> PathBuf {
        let path = self.0.join(name);
        std::fs::write(&path, bytes).expect("write scratch file");
        path
    }

    fn root(&self) -> &Path {
        &self.0
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn engine_info_reports_the_wrapper_contract() {
    let output = binary()
        .arg("engine-info")
        .output()
        .expect("run engine-info");
    assert_eq!(output.status.code(), Some(0), "{}", stderr_text(&output));
    let info: Value = serde_json::from_str(&stdout_text(&output)).expect("engine-info prints JSON");
    assert_eq!(info["name"], "openbooks-verify");
    assert_eq!(info["schema_version"], "openbooks.v1");
    assert_eq!(info["layout_api"], 1);
    assert_eq!(
        info["layouts"],
        serde_json::json!(["bank_csv.v1", "bank_csv_signed.v1"])
    );
    assert_eq!(info["linker"], false);
    assert!(info["version"].as_str().is_some_and(|v| !v.is_empty()));
}

#[test]
fn engine_info_rejects_extra_arguments() {
    let output = binary()
        .args(["engine-info", "extra"])
        .output()
        .expect("run engine-info with an argument");
    assert_eq!(output.status.code(), Some(2));
    assert!(stderr_text(&output).contains("engine-info takes no arguments"));
}

#[test]
fn doctor_reports_a_passing_proof() {
    let output = binary().arg("doctor").output().expect("run doctor");
    assert_eq!(output.status.code(), Some(0), "{}", stderr_text(&output));
    let report: Value = serde_json::from_str(&stdout_text(&output)).expect("doctor prints JSON");
    assert_eq!(report["schema"], "openbooks.doctor.v1");
    assert_eq!(report["ok"], true);
    assert_eq!(report["summary"]["fail"], 0);
    let checks = report["checks"].as_array().expect("checks is an array");
    let proof = checks
        .iter()
        .find(|c| c["id"] == "engine.proof")
        .expect("doctor runs the live proof");
    assert_eq!(proof["status"], "pass");
    assert!(checks.iter().all(|c| c["detail"].is_string()));
}

#[test]
fn run_machine_writes_one_document_per_input_and_reports_each_line() {
    let scratch = Scratch::new("machine");
    let balanced = scratch.file("balanced.csv", BALANCED.as_bytes());
    let tampered = scratch.file("tampered.csv", TAMPERED.as_bytes());
    let pdf = scratch.file("scan.pdf", PDF_STUB);
    let out_dir = scratch.root().join("out");

    let output = binary()
        .args(["run", "--machine", "--out"])
        .arg(&out_dir)
        .args(["--currency", "INR", "--date-order", "dmy"])
        .args([&balanced, &tampered, &pdf])
        .output()
        .expect("run run --machine");
    assert_eq!(output.status.code(), Some(1), "{}", stderr_text(&output));

    let lines: Vec<Value> = stdout_text(&output)
        .lines()
        .map(|line| serde_json::from_str(line).expect("each stdout line is JSON"))
        .collect();
    assert_eq!(lines.len(), 3);

    assert_eq!(lines[0]["file"], "balanced.csv");
    assert_eq!(lines[0]["status"], "ok");
    assert!(lines[0]["code"].is_null());
    assert_eq!(lines[1]["file"], "tampered.csv");
    assert_eq!(lines[1]["status"], "refused");
    assert_eq!(lines[1]["code"], "BALANCE_MISMATCH");
    assert_eq!(lines[2]["file"], "scan.pdf");
    assert_eq!(lines[2]["status"], "refused");
    assert_eq!(lines[2]["code"], "UNSUPPORTED_INPUT");

    let expected_bytes: [&[u8]; 3] = [BALANCED.as_bytes(), TAMPERED.as_bytes(), PDF_STUB];
    for (line, bytes) in lines.iter().zip(expected_bytes) {
        let sha = sha256_hex(bytes);
        let output_path = PathBuf::from(line["output"].as_str().expect("output is a path"));
        assert_eq!(
            output_path.file_name().and_then(|n| n.to_str()),
            Some(format!("{sha}.json").as_str())
        );
        let doc: Value =
            serde_json::from_slice(&std::fs::read(&output_path).expect("read proof document"))
                .expect("proof document is JSON");
        let recorded = doc["file"]["sha256"]
            .as_str()
            .or_else(|| doc["error"]["file_sha256"].as_str());
        assert_eq!(recorded, Some(sha.as_str()));
    }
}

#[test]
fn run_machine_exits_zero_when_every_input_releases() {
    let scratch = Scratch::new("machine-ok");
    let balanced = scratch.file("balanced.csv", BALANCED.as_bytes());
    let output = binary()
        .args(["run", "--machine", "--out"])
        .arg(scratch.root().join("out"))
        .args(["--currency", "INR", "--date-order", "dmy"])
        .arg(&balanced)
        .output()
        .expect("run run --machine");
    assert_eq!(output.status.code(), Some(0), "{}", stderr_text(&output));
}

#[test]
fn run_machine_requires_out_directory() {
    let scratch = Scratch::new("machine-usage");
    let balanced = scratch.file("balanced.csv", BALANCED.as_bytes());
    let output = binary()
        .args(["run", "--machine"])
        .arg(&balanced)
        .output()
        .expect("run run --machine without --out");
    assert_eq!(output.status.code(), Some(2));
    assert!(stderr_text(&output).contains("--out"));
}

#[test]
fn run_machine_preflight_stops_the_whole_run_before_any_output() {
    let scratch = Scratch::new("machine-preflight");
    let balanced = scratch.file("balanced.csv", BALANCED.as_bytes());
    let missing = scratch.root().join("missing.csv");
    let out_dir = scratch.root().join("out");
    let output = binary()
        .args(["run", "--machine", "--out"])
        .arg(&out_dir)
        .args(["--currency", "INR", "--date-order", "dmy"])
        .args([&balanced, &missing])
        .output()
        .expect("run run --machine with a missing input");
    assert_eq!(output.status.code(), Some(2), "{}", stderr_text(&output));
    assert!(stdout_text(&output).is_empty());
    let written = std::fs::read_dir(&out_dir)
        .map(|entries| entries.count())
        .unwrap_or(0);
    assert_eq!(written, 0);
}

#[test]
fn released_document_carries_source_evidence_per_cell() {
    let scratch = Scratch::new("evidence");
    let balanced = scratch.file("balanced.csv", BALANCED.as_bytes());
    let out_dir = scratch.root().join("out");
    let output = binary()
        .args(["run", "--machine", "--out"])
        .arg(&out_dir)
        .args(["--currency", "INR", "--date-order", "dmy"])
        .arg(&balanced)
        .output()
        .expect("run run --machine");
    assert_eq!(output.status.code(), Some(0), "{}", stderr_text(&output));
    let line: Value = serde_json::from_str(stdout_text(&output).trim()).expect("one result line");
    let doc: Value = serde_json::from_slice(
        &std::fs::read(line["output"].as_str().expect("output path")).expect("read document"),
    )
    .expect("document is JSON");

    let evidence = doc["evidence"].as_object().expect("evidence is an object");
    assert_eq!(evidence.len(), 7);
    assert_eq!(evidence["batch-1.opening"]["row"], 2);
    assert_eq!(evidence["batch-1.opening"]["raw_text"], "1000.00");

    let salary_amount = &doc["evidence"]["txn-00001.amount"];
    assert_eq!(salary_amount["row"], 3);
    assert_eq!(salary_amount["raw_text"], "500.00");
    assert_eq!(salary_amount["method"], "parser");
    assert!(salary_amount["page"].is_null());
    assert!(salary_amount["bbox"].is_null());
    assert_eq!(salary_amount["provenance"], "SOURCE_OBSERVED");

    let rent_balance = &doc["evidence"]["txn-00002.balance_after"];
    assert_eq!(rent_balance["row"], 4);
    assert_eq!(rent_balance["raw_text"], "1299.50");

    let rent_date = &doc["evidence"]["txn-00002.date"];
    assert_eq!(rent_date["raw_text"], "03/01/2026");
}

#[test]
fn single_file_mode_still_prints_the_document_and_exit_code() {
    let scratch = Scratch::new("single");
    let balanced = scratch.file("balanced.csv", BALANCED.as_bytes());
    let output = binary()
        .arg(&balanced)
        .args(["--currency", "INR", "--date-order", "dmy"])
        .output()
        .expect("run single-file mode");
    assert_eq!(output.status.code(), Some(0), "{}", stderr_text(&output));
    let doc: Value = serde_json::from_str(&stdout_text(&output)).expect("single mode prints JSON");
    assert_eq!(doc["status"], "ok");
    assert_eq!(doc["file"]["name"], "balanced.csv");
}
