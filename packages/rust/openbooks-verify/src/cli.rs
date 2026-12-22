use std::path::PathBuf;
use std::str::FromStr;

use rust_decimal::Decimal;

use crate::process::Params;

pub const USAGE: &str = "usage:\n  openbooks-verify FILE [flags]\n  openbooks-verify engine-info\n  openbooks-verify doctor\n  openbooks-verify run --machine --out DIR [flags] FILE...\nflags: [--currency CODE] [--opening AMOUNT] [--date-order dmy|mdy] [--account NAME] [--allow-derived-opening]";

#[derive(Debug)]
pub enum Command {
    Single {
        path: PathBuf,
        params: Params,
    },
    EngineInfo,
    Doctor,
    Machine {
        paths: Vec<PathBuf>,
        out: PathBuf,
        params: Params,
    },
}

#[derive(Default)]
struct Parsed {
    params: Params,
    paths: Vec<PathBuf>,
    machine: bool,
    out: Option<PathBuf>,
}

pub fn parse(args: &[String]) -> Result<Command, String> {
    match args.first().map(String::as_str) {
        Some("engine-info") => no_arguments("engine-info", args).map(|()| Command::EngineInfo),
        Some("doctor") => no_arguments("doctor", args).map(|()| Command::Doctor),
        Some("run") => parse_run(&args[1..]),
        _ => parse_single(args),
    }
}

fn no_arguments(name: &str, args: &[String]) -> Result<(), String> {
    match args.len() {
        1 => Ok(()),
        _ => Err(format!("{name} takes no arguments")),
    }
}

fn parse_single(args: &[String]) -> Result<Command, String> {
    let parsed = parse_flags(args)?;
    if parsed.machine || parsed.out.is_some() {
        return Err("--machine and --out need the run command".to_owned());
    }
    match parsed.paths.as_slice() {
        [] => Err("no file given".to_owned()),
        [path] => Ok(Command::Single {
            path: path.clone(),
            params: parsed.params,
        }),
        _ => Err("more than one file given".to_owned()),
    }
}

fn parse_run(args: &[String]) -> Result<Command, String> {
    let parsed = parse_flags(args)?;
    if !parsed.machine {
        return Err("run needs --machine".to_owned());
    }
    let out = parsed
        .out
        .ok_or_else(|| "run --machine needs --out DIR".to_owned())?;
    if parsed.paths.is_empty() {
        return Err("no file given".to_owned());
    }
    Ok(Command::Machine {
        paths: parsed.paths,
        out,
        params: parsed.params,
    })
}

fn parse_flags(args: &[String]) -> Result<Parsed, String> {
    let mut parsed = Parsed::default();
    let mut argv = args.iter();
    while let Some(arg) = argv.next() {
        match arg.as_str() {
            "--machine" => parsed.machine = true,
            "--out" => parsed.out = Some(PathBuf::from(value(&mut argv, "--out")?)),
            "--currency" => parsed.params.currency = Some(value(&mut argv, "--currency")?),
            "--opening" => {
                let raw = value(&mut argv, "--opening")?;
                parsed.params.opening =
                    Some(Decimal::from_str(raw.trim()).map_err(|e| format!("--opening: {e}"))?);
            }
            "--date-order" => {
                let raw = value(&mut argv, "--date-order")?;
                if raw != "dmy" && raw != "mdy" {
                    return Err(format!("--date-order must be dmy or mdy, got {raw:?}"));
                }
                parsed.params.date_order = Some(raw);
            }
            "--account" => parsed.params.account = Some(value(&mut argv, "--account")?),
            "--allow-derived-opening" => parsed.params.allow_derived_opening = true,
            other if other.starts_with("--") => return Err(format!("unknown option {other}")),
            _ => parsed.paths.push(PathBuf::from(arg)),
        }
    }
    Ok(parsed)
}

fn value(argv: &mut std::slice::Iter<'_, String>, flag: &str) -> Result<String, String> {
    argv.next()
        .cloned()
        .ok_or_else(|| format!("{flag} needs a value"))
}
