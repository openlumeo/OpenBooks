use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{self, Read},
    path::Path,
};

pub fn verify_artifacts(directory: &Path) -> Result<(), String> {
    verify_manifest(
        directory,
        "manifest.json",
        &["tokens.pkl", "evidence.jsonl.gz"],
        Some(1),
    )
}

pub fn verify_candidate(directory: &Path) -> Result<(), String> {
    verify_manifest(
        directory,
        "roles_manifest.json",
        &[
            "roles_head.pt",
            "roles_calibration.json",
            "roles_metrics.json",
        ],
        None,
    )
}

fn verify_manifest(
    directory: &Path,
    manifest_name: &str,
    names: &[&str],
    version: Option<u64>,
) -> Result<(), String> {
    let manifest = std::fs::read(directory.join(manifest_name))
        .map_err(|error| format!("cannot read {manifest_name}: {error}"))?;
    let manifest: Value = serde_json::from_slice(&manifest)
        .map_err(|error| format!("invalid manifest.json: {error}"))?;
    if version
        .is_some_and(|version| manifest.get("version").and_then(Value::as_u64) != Some(version))
    {
        return Err("unsupported replay cache version".into());
    }
    let artifacts = manifest
        .get("artifacts_sha256")
        .and_then(Value::as_object)
        .ok_or("manifest has no artifacts_sha256 object")?;
    if artifacts.len() != names.len() || names.iter().any(|name| !artifacts.contains_key(*name)) {
        return Err("manifest artifact list does not match the expected files".into());
    }
    for name in names {
        let expected = artifacts
            .get(*name)
            .and_then(Value::as_str)
            .ok_or_else(|| format!("manifest has no digest for {name}"))?;
        let path = directory.join(name);
        let file = File::open(&path).map_err(|error| format!("cannot read {name}: {error}"))?;
        if !matches_file_digest(file, expected)
            .map_err(|error| format!("cannot hash {}: {error}", path.display()))?
        {
            return Err(format!("artifact changed: {name}"));
        }
    }
    Ok(())
}

#[cfg(test)]
fn matches_digest(bytes: &[u8], expected: &str) -> bool {
    expected.len() == 64
        && expected.bytes().all(|byte| byte.is_ascii_hexdigit())
        && format!("{:x}", Sha256::digest(bytes)).eq_ignore_ascii_case(expected)
}

fn matches_file_digest(mut file: File, expected: &str) -> io::Result<bool> {
    if expected.len() != 64 || !expected.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Ok(false);
    }
    let mut digest = Sha256::new();
    let mut buffer = [0; 64 * 1024];
    loop {
        let count = file.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        digest.update(&buffer[..count]);
    }
    Ok(format!("{:x}", digest.finalize()).eq_ignore_ascii_case(expected))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verifies_artifact_digest_and_rejects_tampering() {
        let digest = format!("{:x}", Sha256::digest(b"cache"));
        let upper = digest.to_ascii_uppercase();
        assert!(matches_digest(b"cache", &digest));
        assert!(matches_digest(b"cache", &upper));
        assert!(!matches_digest(b"tampered", &digest));
        assert!(!matches_digest(b"cache", "not-a-digest"));
    }

    #[test]
    fn verifies_manifest_artifacts_and_detects_changed_content() {
        let directory = std::env::temp_dir().join(format!(
            "openbooks-role-cache-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&directory).unwrap();
        let token_digest = format!("{:x}", Sha256::digest(b"tokens"));
        let evidence_digest = format!("{:x}", Sha256::digest(b"evidence"));
        std::fs::write(directory.join("tokens.pkl"), b"tokens").unwrap();
        std::fs::write(directory.join("evidence.jsonl.gz"), b"evidence").unwrap();
        std::fs::write(
            directory.join("manifest.json"),
            serde_json::json!({
                "version": 1,
                "artifacts_sha256": {
                    "tokens.pkl": token_digest,
                    "evidence.jsonl.gz": evidence_digest
                }
            })
            .to_string(),
        )
        .unwrap();
        assert!(verify_artifacts(&directory).is_ok());
        std::fs::write(directory.join("tokens.pkl"), b"changed").unwrap();
        assert!(
            verify_artifacts(&directory)
                .unwrap_err()
                .contains("artifact changed")
        );
        let candidate_files = [
            ("roles_head.pt", b"weights".as_slice()),
            ("roles_calibration.json", b"calibration".as_slice()),
            ("roles_metrics.json", b"metrics".as_slice()),
        ];
        let hashes: serde_json::Map<String, Value> = candidate_files
            .iter()
            .map(|(name, bytes)| {
                std::fs::write(directory.join(name), bytes).unwrap();
                (
                    (*name).to_string(),
                    Value::String(format!("{:x}", Sha256::digest(bytes))),
                )
            })
            .collect();
        std::fs::write(
            directory.join("roles_manifest.json"),
            serde_json::json!({"artifacts_sha256": hashes}).to_string(),
        )
        .unwrap();
        assert!(verify_candidate(&directory).is_ok());
        std::fs::remove_file(directory.join("tokens.pkl")).unwrap();
        std::fs::remove_file(directory.join("evidence.jsonl.gz")).unwrap();
        std::fs::remove_file(directory.join("manifest.json")).unwrap();
        for (name, _) in candidate_files {
            std::fs::remove_file(directory.join(name)).unwrap();
        }
        std::fs::remove_file(directory.join("roles_manifest.json")).unwrap();
        std::fs::remove_dir(directory).unwrap();
    }
}
