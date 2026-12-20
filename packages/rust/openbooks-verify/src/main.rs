use std::io::Write;
use std::process::ExitCode;

use openbooks_verify::cli::{self, Command, USAGE};
use openbooks_verify::engine::{doctor, engine_info};
use openbooks_verify::machine::run_machine;
use openbooks_verify::process::{dump, process, Params};
use openbooks_verify::Failure;
use serde_json::{json, Value};

const EXIT_OK: u8 = 0;
const EXIT_REFUSED: u8 = 1;
const EXIT_ERROR: u8 = 2;
const EXIT_NOT_PORTED: u8 = 5;

fn usage(message: &str) -> ExitCode {
    eprintln!("openbooks-verify: {message}");
    eprintln!("{USAGE}");
    ExitCode::from(EXIT_ERROR)
}

fn emit(doc: &Value, code: u8) -> ExitCode {
    let mut stdout = std::io::stdout().lock();
    match stdout.write_all(dump(doc).as_bytes()) {
        Ok(()) => ExitCode::from(code),
        Err(_) => ExitCode::from(EXIT_ERROR),
    }
}

fn single(path: &std::path::Path, params: &Params) -> ExitCode {
    match process(path, params) {
        Ok(doc) => {
            let refused = doc.get("status").and_then(Value::as_str) == Some("refused");
            emit(&doc, if refused { EXIT_REFUSED } else { EXIT_OK })
        }
        Err(Failure::NotPorted(what)) => emit(
            &json!({"status": "not_ported", "reason": what}),
            EXIT_NOT_PORTED,
        ),
        Err(Failure::Refused(r)) => emit(
            &json!({"status": "refused", "data": null, "error": {"code": r.code.as_str(), "message": r.message}}),
            EXIT_REFUSED,
        ),
    }
}

fn machine(paths: &[std::path::PathBuf], out: &std::path::Path, params: &Params) -> ExitCode {
    let mut stdout = std::io::stdout().lock();
    match run_machine(paths, out, params, &mut stdout) {
        Ok(refused) => ExitCode::from(if refused { EXIT_REFUSED } else { EXIT_OK }),
        Err(message) => {
            eprintln!("openbooks-verify: {message}");
            ExitCode::from(EXIT_ERROR)
        }
    }
}

fn run() -> ExitCode {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    match cli::parse(&argv) {
        Err(message) => usage(&message),
        Ok(Command::EngineInfo) => emit(&engine_info(), EXIT_OK),
        Ok(Command::Doctor) => {
            let report = doctor();
            let ok = report.get("ok").and_then(Value::as_bool) == Some(true);
            emit(&report, if ok { EXIT_OK } else { EXIT_REFUSED })
        }
        Ok(Command::Machine { paths, out, params }) => machine(&paths, &out, &params),
        Ok(Command::Single { path, params }) => single(&path, &params),
    }
}

fn main() -> ExitCode {
    run()
}
