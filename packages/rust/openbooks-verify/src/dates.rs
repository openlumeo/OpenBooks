use std::sync::LazyLock;

use regex::Regex;

use crate::error::{refuse, Code, Failure};

pub const YEAR_MIN: i64 = 1970;
pub const YEAR_MAX: i64 = 2100;

const TEXT_FORMATS: &[&str] = &[
    "%Y-%m-%d",
    "%d-%b-%Y",
    "%d %b %Y",
    "%d %B %Y",
    "%d-%B-%Y",
    "%Y/%m/%d",
    "%Y%m%d",
    "%d-%b-%y",
    "%d %b %y",
    "%d/%b/%Y",
    "%d/%b/%y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%d %b, %Y",
];
const DMY_FORMATS: &[&str] = &[
    "%d/%m/%Y", "%d-%m-%Y", "%d/%m/%y", "%d-%m-%y", "%d.%m.%Y", "%d.%m.%y",
];
const MDY_FORMATS: &[&str] = &[
    "%m/%d/%Y", "%m-%d-%Y", "%m/%d/%y", "%m-%d-%y", "%m.%d.%Y", "%m.%d.%y",
];

const MONTHS_SHORT: [&str; 12] = [
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];
const MONTHS_LONG: [&str; 12] = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
];

static NUMERIC_HEAD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s*([0-9]{1,2})[/.-]([0-9]{1,2})[/.-][0-9]{2,4}\b").expect("static pattern")
});
static TIME_TAIL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[ T][0-9]{1,2}:[0-9]{2}(:[0-9]{2})?(\s?[APap][Mm])?(\.[0-9]+)?(Z|[+-][0-9]{2}:?[0-9]{2})?$")
        .expect("static pattern")
});
static SEPT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\bSept\b").expect("static pattern"));

pub fn is_numeric_shape(s: &str) -> bool {
    ['/', '.', '-'].iter().any(|&sep| {
        let parts: Vec<&str> = s.split(sep).collect();
        parts.len() == 3
            && (1..=2).contains(&parts[0].len())
            && parts[0].bytes().all(|b| b.is_ascii_digit())
            && (1..=2).contains(&parts[1].len())
            && parts[1].bytes().all(|b| b.is_ascii_digit())
            && (parts[2].len() == 2 || parts[2].len() == 4)
            && parts[2].bytes().all(|b| b.is_ascii_digit())
    })
}

pub fn resolve_date_order(
    raws: &[&str],
    forced: Option<&str>,
    place: &str,
) -> Result<String, Failure> {
    let mut first_big = false;
    let mut second_big = false;
    let mut numeric = false;
    for raw in raws {
        if let Some(m) = NUMERIC_HEAD.captures(raw) {
            numeric = true;
            first_big |= m[1].parse::<u32>().unwrap_or(0) > 12;
            second_big |= m[2].parse::<u32>().unwrap_or(0) > 12;
        }
    }
    if first_big && second_big {
        return Err(refuse(
            Code::ParseError,
            format!("{place}: both day-first and month-first dates in one file"),
        ));
    }
    match forced {
        Some("dmy") => {
            if second_big {
                return Err(refuse(
                    Code::ParseError,
                    format!("{place}: declared day-first order contradicts the data: a month-first date is present"),
                ));
            }
            return Ok("dmy".to_owned());
        }
        Some("mdy") => {
            if first_big {
                return Err(refuse(
                    Code::ParseError,
                    format!("{place}: declared month-first order contradicts the data: a day-first date is present"),
                ));
            }
            return Ok("mdy".to_owned());
        }
        _ => {}
    }
    if first_big || second_big {
        return Ok(if first_big { "dmy" } else { "mdy" }.to_owned());
    }
    if numeric {
        return Err(refuse(
            Code::AmbiguousDate,
            format!("{place}: day/month order is ambiguous; declare --date-order dmy or mdy"),
        ));
    }
    Ok("dmy".to_owned())
}

#[derive(Clone, Copy)]
enum Field {
    Day,
    Month,
    Year4,
    Year2,
    MonthShort,
    MonthLong,
}

#[derive(Clone, Copy)]
enum Token {
    Literal(char),
    Blank,
    Field(Field),
}

fn tokenize(format: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut chars = format.chars();
    while let Some(c) = chars.next() {
        if c == '%' {
            let spec = chars.next().unwrap_or('%');
            out.push(Token::Field(match spec {
                'd' => Field::Day,
                'm' => Field::Month,
                'Y' => Field::Year4,
                'y' => Field::Year2,
                'b' => Field::MonthShort,
                _ => Field::MonthLong,
            }));
        } else if c.is_whitespace() {
            if !matches!(out.last(), Some(Token::Blank)) {
                out.push(Token::Blank);
            }
        } else {
            out.push(Token::Literal(c));
        }
    }
    out
}

#[derive(Default, Clone, Copy)]
struct Parsed {
    day: Option<u32>,
    month: Option<u32>,
    year: Option<(i64, bool)>,
}

fn digits_at(s: &[u8], pos: usize, len: usize) -> bool {
    pos + len <= s.len() && s[pos..pos + len].iter().all(|b| b.is_ascii_digit())
}

fn number_at(s: &[u8], pos: usize, len: usize) -> i64 {
    s[pos..pos + len]
        .iter()
        .fold(0i64, |acc, b| acc * 10 + i64::from(b - b'0'))
}

fn name_at(s: &[u8], pos: usize, names: &[&str]) -> Option<(u32, usize)> {
    names.iter().enumerate().find_map(|(i, name)| {
        let n = name.len();
        (pos + n <= s.len() && s[pos..pos + n].eq_ignore_ascii_case(name.as_bytes()))
            .then_some((i as u32 + 1, pos + n))
    })
}

fn go(
    tokens: &[Token],
    index: usize,
    s: &[u8],
    pos: usize,
    acc: Parsed,
) -> Option<(Parsed, usize)> {
    let Some(token) = tokens.get(index) else {
        return Some((acc, pos));
    };
    match *token {
        Token::Literal(c) => {
            if pos < s.len() && (s[pos] as char).eq_ignore_ascii_case(&c) {
                go(tokens, index + 1, s, pos + 1, acc)
            } else {
                None
            }
        }
        Token::Blank => {
            if pos < s.len() && (s[pos] as char).is_whitespace() {
                let mut end = pos;
                while end < s.len() && (s[end] as char).is_whitespace() {
                    end += 1;
                }
                go(tokens, index + 1, s, end, acc)
            } else {
                None
            }
        }
        Token::Field(field) => {
            let candidates: Vec<(Parsed, usize)> = match field {
                Field::Day | Field::Month => {
                    let limit = if matches!(field, Field::Day) { 31 } else { 12 };
                    let mut out = Vec::new();
                    for len in [2usize, 1] {
                        if digits_at(s, pos, len) {
                            let value = number_at(s, pos, len);
                            if (1..=limit).contains(&value) {
                                let mut next = acc;
                                if matches!(field, Field::Day) {
                                    next.day = Some(value as u32);
                                } else {
                                    next.month = Some(value as u32);
                                }
                                out.push((next, pos + len));
                            }
                        }
                    }
                    out
                }
                Field::Year4 => {
                    if digits_at(s, pos, 4) {
                        let mut next = acc;
                        next.year = Some((number_at(s, pos, 4), false));
                        vec![(next, pos + 4)]
                    } else {
                        Vec::new()
                    }
                }
                Field::Year2 => {
                    if digits_at(s, pos, 2) {
                        let mut next = acc;
                        next.year = Some((number_at(s, pos, 2), true));
                        vec![(next, pos + 2)]
                    } else {
                        Vec::new()
                    }
                }
                Field::MonthShort | Field::MonthLong => {
                    let names: &[&str] = if matches!(field, Field::MonthShort) {
                        &MONTHS_SHORT
                    } else {
                        &MONTHS_LONG
                    };
                    match name_at(s, pos, names) {
                        Some((month, end)) => {
                            let mut next = acc;
                            next.month = Some(month);
                            vec![(next, end)]
                        }
                        None => Vec::new(),
                    }
                }
            };
            candidates
                .into_iter()
                .find_map(|(next, end)| go(tokens, index + 1, s, end, next))
        }
    }
}

fn days_in_month(year: i64, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        _ => {
            let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
            if leap {
                29
            } else {
                28
            }
        }
    }
}

fn parse_with(format: &str, s: &str) -> Option<(i64, u32, u32)> {
    let bytes = s.as_bytes();
    let tokens = tokenize(format);
    let (parsed, end) = go(&tokens, 0, bytes, 0, Parsed::default())?;
    if end != bytes.len() {
        return None;
    }
    let (raw_year, two_digit) = parsed.year?;
    let year = if two_digit {
        if raw_year >= 69 {
            1900 + raw_year
        } else {
            2000 + raw_year
        }
    } else {
        raw_year
    };
    let month = parsed.month?;
    let day = parsed.day?;
    if !(1..=12).contains(&month) || day == 0 || day > days_in_month(year, month) {
        return None;
    }
    let final_year = if format.contains("%y") && year < 2000 {
        year + 100
    } else {
        year
    };
    Some((final_year, month, day))
}

pub fn to_date(raw: &str, place: &str, order: &str) -> Result<String, Failure> {
    let stripped = TIME_TAIL.replace_all(raw.trim(), "");
    let s = SEPT.replace_all(&stripped, "Sep").into_owned();
    let numeric = is_numeric_shape(&s);
    let order_formats = if order == "mdy" {
        MDY_FORMATS
    } else {
        DMY_FORMATS
    };
    let formats: Vec<&str> = if numeric {
        order_formats
            .iter()
            .chain(TEXT_FORMATS.iter())
            .copied()
            .collect()
    } else {
        TEXT_FORMATS
            .iter()
            .chain(order_formats.iter())
            .copied()
            .collect()
    };
    for format in formats {
        if format == "%Y%m%d" && !(s.bytes().all(|b| b.is_ascii_digit()) && s.len() == 8) {
            continue;
        }
        let Some((year, month, day)) = parse_with(format, &s) else {
            continue;
        };
        if !(YEAR_MIN..=YEAR_MAX).contains(&year) {
            return Err(refuse(
                Code::ParseError,
                format!("{place}: implausible year in date {raw:?}"),
            ));
        }
        return Ok(format!("{year:04}-{month:02}-{day:02}"));
    }
    Err(refuse(
        Code::ParseError,
        format!("{place}: unreadable date {raw:?}"),
    ))
}
