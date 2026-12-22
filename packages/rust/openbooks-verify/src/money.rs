use std::str::FromStr;
use std::sync::LazyLock;

use regex::Regex;
use rust_decimal::Decimal;
use serde_json::{json, Value};

use crate::currency_table::CURRENT;
use crate::error::{refuse, Code, Failure};

pub const MAX_AMOUNT_DIGITS: usize = 18;

static PLAIN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[0-9]+(\.[0-9]+)?$").expect("static pattern"));
static WESTERN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[0-9]{1,3}(,[0-9]{3})+(\.[0-9]+)?$").expect("static pattern"));
static INDIAN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[0-9]{1,2}(,[0-9]{2})*,[0-9]{3}(\.[0-9]+)?$").expect("static pattern")
});

fn strip_suffix_ci<'a>(s: &'a str, suffix: &str) -> Option<&'a str> {
    let n = suffix.len();
    if s.len() < n {
        return None;
    }
    let cut = s.len() - n;
    if s.as_bytes()[cut..].eq_ignore_ascii_case(suffix.as_bytes()) {
        Some(&s[..cut])
    } else {
        None
    }
}

pub fn to_dec(raw: &str, place: &str, blank_zero: bool, dr_cr: bool) -> Result<Decimal, Failure> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return if blank_zero {
            Ok(Decimal::ZERO)
        } else {
            Err(refuse(Code::ParseError, format!("{place}: empty amount")))
        };
    }
    let mut negative = false;
    let mut s = trimmed.to_owned();
    if dr_cr {
        if let Some(rest) = strip_suffix_ci(&s, "dr") {
            negative = !negative;
            s = rest.trim().to_owned();
        } else if let Some(rest) = strip_suffix_ci(&s, "cr") {
            s = rest.trim().to_owned();
        }
    }
    if s.len() >= 2 && s.starts_with('(') && s.ends_with(')') {
        negative = !negative;
        s = s[1..s.len() - 1].trim().to_owned();
    }
    if let Some(rest) = s.strip_prefix('-') {
        negative = !negative;
        s = rest.trim().to_owned();
    } else if let Some(rest) = s.strip_prefix('+') {
        s = rest.trim().to_owned();
    }
    let well_formed = if s.contains(',') {
        WESTERN.is_match(&s) || INDIAN.is_match(&s)
    } else {
        PLAIN.is_match(&s)
    };
    if !well_formed {
        return Err(refuse(
            Code::ParseError,
            format!("{place}: not a number: {raw:?}"),
        ));
    }
    let digits = s.chars().filter(|c| c.is_ascii_digit()).count();
    if digits > MAX_AMOUNT_DIGITS {
        let shown: String = raw.trim().chars().take(40).collect();
        return Err(refuse(
            Code::ParseError,
            format!("{place}: amount has more than {MAX_AMOUNT_DIGITS} digits: {shown:?}"),
        ));
    }
    let value = Decimal::from_str(&s.replace(',', "")).map_err(|e| {
        refuse(
            Code::ParseError,
            format!("{place}: not a number: {raw:?} ({e})"),
        )
    })?;
    Ok(if negative { -value } else { value })
}

pub fn exponent_of(code: &str) -> Result<u32, Failure> {
    match CURRENT.iter().find(|(c, _)| *c == code) {
        None => Err(refuse(
            Code::ParseError,
            format!("currency code {code:?} is not an ISO 4217 code"),
        )),
        Some((_, None)) => Err(refuse(
            Code::ParseError,
            format!("currency code {code:?} has no defined minor unit (ISO 4217 N.A.)"),
        )),
        Some((_, Some(unit))) => Ok(*unit),
    }
}

pub fn fmt(value: Decimal, currency: &str) -> Result<String, Failure> {
    let exponent = exponent_of(currency)?;
    let limit = Decimal::from(10u64.pow(MAX_AMOUNT_DIGITS as u32));
    if value.abs() >= limit {
        return Err(refuse(
            Code::ParseError,
            format!(
                "amount is not a finite number with at most {MAX_AMOUNT_DIGITS} integer digits"
            ),
        ));
    }
    let rounded = value.round_dp(exponent);
    if rounded != value {
        return Err(refuse(
            Code::ParseError,
            format!("{value} has more decimals than {currency} allows"),
        ));
    }
    if rounded.is_zero() {
        return Ok("0".to_owned());
    }
    let mut out = rounded;
    out.rescale(exponent);
    Ok(out.to_string())
}

pub fn money(value: Decimal, currency: &str) -> Result<Value, Failure> {
    Ok(json!({ "amount": fmt(value, currency)?, "currency": currency }))
}

pub fn amount_str(value: Decimal, currency: &str) -> Result<String, Failure> {
    Ok(format!("{} {}", fmt(value, currency)?, currency))
}
