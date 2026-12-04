use std::path::PathBuf;

#[path = "../cache.rs"]
mod cache;

fn main() {
    let mut args = std::env::args_os().skip(1);
    let Some(kind) = args.next() else {
        eprintln!("usage: verify_role_cache <replay-cache|candidate> DIRECTORY");
        std::process::exit(2);
    };
    if kind == "--help" || kind == "-h" {
        println!("usage: verify_role_cache <replay-cache|candidate> DIRECTORY");
        return;
    }
    let Some(directory) = args.next().map(PathBuf::from) else {
        eprintln!("usage: verify_role_cache <replay-cache|candidate> DIRECTORY");
        std::process::exit(2);
    };
    let result = match kind.to_str() {
        Some("replay-cache") => cache::verify_artifacts(&directory),
        Some("candidate") => cache::verify_candidate(&directory),
        _ => {
            eprintln!("usage: verify_role_cache <replay-cache|candidate> DIRECTORY");
            std::process::exit(2);
        }
    };
    if let Err(error) = result {
        eprintln!("verify_role_cache: {error}");
        std::process::exit(1);
    }
    println!("artifact hashes verified");
}
