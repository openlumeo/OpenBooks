use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::error::{Code, Failure};
use crate::process::{dump, process_bytes, refused_doc, sha256_hex, Params};

pub fn run_machine(
    paths: &[PathBuf],
    out: &Path,
    params: &Params,
    stdout: &mut impl Write,
) -> Result<bool, String> {
    let expected = preflight(paths)?;
    fs::create_dir_all(out).map_err(|e| format!("cannot create {}: {e}", out.display()))?;
    let out_dir =
        std::path::absolute(out).map_err(|e| format!("cannot resolve {}: {e}", out.display()))?;
    let mut any_refused = false;
    for (path, expected_sha) in paths.iter().zip(&expected) {
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        let bytes = fs::read(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
        let sha = sha256_hex(&bytes);
        if &sha != expected_sha {
            return Err(format!(
                "{} changed while the run was starting; rerun",
                path.display()
            ));
        }
        let doc = match process_bytes(&name, &bytes, params) {
            Ok(doc) => doc,
            Err(Failure::NotPorted(what)) => refused_doc(
                Code::UnsupportedInput,
                &format!("not ported to the native engine yet: {what}"),
                &sha,
            ),
            Err(Failure::Refused(r)) => refused_doc(r.code, &r.message, &sha),
        };
        let refused = doc.get("status").and_then(Value::as_str) == Some("refused");
        any_refused |= refused;
        let target = out_dir.join(format!("{sha}.json"));
        fs::write(&target, dump(&doc))
            .map_err(|e| format!("cannot write {}: {e}", target.display()))?;
        let code = if refused {
            doc.pointer("/error/code").cloned().unwrap_or(Value::Null)
        } else {
            Value::Null
        };
        let line = json!({
            "file": name,
            "status": if refused { "refused" } else { "ok" },
            "code": code,
            "output": target.display().to_string(),
        });
        writeln!(stdout, "{line}").map_err(|e| format!("cannot write results: {e}"))?;
    }
    Ok(any_refused)
}

fn preflight(paths: &[PathBuf]) -> Result<Vec<String>, String> {
    paths.iter().map(|path| file_sha256(path)).collect()
}

fn file_sha256(path: &Path) -> Result<String, String> {
    let metadata =
        fs::metadata(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    if !metadata.is_file() {
        return Err(format!("not a regular file: {}", path.display()));
    }
    let mut file = File::open(path).map_err(|e| format!("cannot open {}: {e}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; 1 << 16];
    loop {
        let read = file
            .read(&mut buffer)
            .map_err(|e| format!("cannot read {}: {e}", path.display()))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect())
}
