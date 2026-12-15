use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::Read,
    path::PathBuf,
};

#[path = "../offline.rs"]
mod offline;

fn main() {
    let mut args = std::env::args().skip(1);
    let Some(command) = args.next() else {
        usage();
    };
    if command == "--help" || command == "-h" {
        usage_ok();
    }
    let result = match command.as_str() {
        "evaluate" => evaluate(args.collect()),
        "calibrate" => calibrate(args.collect()),
        "gate" => gate(args.collect()),
        _ => {
            usage();
        }
    };
    if let Err(error) = result {
        eprintln!("ml_workflow: {error}");
        std::process::exit(1);
    }
}

fn calibrate(args: Vec<String>) -> Result<(), String> {
    if args.len() != 3 {
        return Err("usage: ml_workflow calibrate MODEL_ARTIFACT INPUT.json OUTPUT.json".into());
    }
    let input: Value = read_json(&args[1])?;
    let actual_hash = sha256_file(&args[0])?;
    if input.get("weights_sha256").and_then(Value::as_str) != Some(actual_hash.as_str()) {
        return Err("weights_sha256 does not match MODEL_ARTIFACT".into());
    }
    let output = offline::fit_calibration(&input)?;
    write_new(&args[2], &output)?;
    println!("wrote fitted calibration to {}", args[2]);
    Ok(())
}

fn sha256_file(path: &str) -> Result<String, String> {
    let mut file =
        File::open(path).map_err(|error| format!("cannot read model artifact: {error}"))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0; 64 * 1024];
    loop {
        let count = file
            .read(&mut buffer)
            .map_err(|error| format!("cannot hash model artifact: {error}"))?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn evaluate(args: Vec<String>) -> Result<(), String> {
    if args.len() != 2 {
        return Err("usage: ml_workflow evaluate INPUT.json OUTPUT.json".into());
    }
    let input: Value = read_json(&args[0])?;
    let output = offline::evaluate(&input)?;
    write_new(&args[1], &output)?;
    println!("wrote held-out metrics to {}", args[1]);
    Ok(())
}

fn gate(args: Vec<String>) -> Result<(), String> {
    if args.len() != 2 {
        return Err("usage: ml_workflow gate CANDIDATE.json BASELINE.json".into());
    }
    let candidate = read_json(&args[0])?;
    let baseline = read_json(&args[1])?;
    let failures = offline::gate_candidate(&candidate, &baseline)?;
    let result = serde_json::json!({ "verdict": if failures.is_empty() { "pass" } else { "reject" }, "failures": failures });
    println!(
        "{}",
        serde_json::to_string_pretty(&result).map_err(|error| error.to_string())?
    );
    if result["verdict"] == "reject" {
        std::process::exit(1);
    }
    Ok(())
}

fn read_json(path: &str) -> Result<Value, String> {
    let bytes = fs::read(path).map_err(|error| format!("cannot read {path}: {error}"))?;
    serde_json::from_slice(&bytes).map_err(|error| format!("invalid JSON in {path}: {error}"))
}

fn write_new(path: &str, value: &Value) -> Result<(), String> {
    let path = PathBuf::from(path);
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|error| {
            format!(
                "cannot create {} without replacing an existing file: {error}",
                path.display()
            )
        })?;
    use std::io::Write;
    file.write_all(&bytes)
        .map_err(|error| format!("cannot write {}: {error}", path.display()))?;
    file.write_all(b"\n")
        .map_err(|error| format!("cannot finish {}: {error}", path.display()))
}

fn usage() -> ! {
    eprintln!(
        "usage: ml_workflow <calibrate MODEL_ARTIFACT INPUT.json OUTPUT.json | evaluate INPUT.json OUTPUT.json | gate CANDIDATE.json BASELINE.json>"
    );
    std::process::exit(2)
}

fn usage_ok() -> ! {
    println!(
        "usage: ml_workflow <calibrate MODEL_ARTIFACT INPUT.json OUTPUT.json | evaluate INPUT.json OUTPUT.json | gate CANDIDATE.json BASELINE.json>"
    );
    std::process::exit(0)
}
