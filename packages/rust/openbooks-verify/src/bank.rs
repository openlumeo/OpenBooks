use std::collections::{BTreeMap, BTreeSet};

use rust_decimal::Decimal;

use crate::dates::{resolve_date_order, to_date};
use crate::error::{refuse, Code, Failure};
use crate::gates::{Provenance, OPENING_NOT_EVIDENCE};
use crate::layout::{bank_cols, opening_row_matches, signed_bank_cols, BANK_CSV_SIGNED};
use crate::money::{exponent_of, to_dec};
use crate::process::Params;

pub type Cols = BTreeMap<&'static str, usize>;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RawCells {
    pub date: String,
    pub amount: String,
    pub balance: String,
}

pub struct Rec {
    pub row: usize,
    pub date: String,
    pub credit: bool,
    pub amount: Decimal,
    pub balance: Decimal,
    pub description: String,
    pub reference: Option<String>,
    pub raw: RawCells,
}

pub struct Txn {
    pub id: String,
    pub row: usize,
    pub date: String,
    pub credit: bool,
    pub amount: Decimal,
    pub balance_after: Decimal,
    pub description: String,
    pub reference: Option<String>,
    pub raw: RawCells,
}

pub struct Statement {
    pub account_number: Option<String>,
    pub currency: String,
    pub opening: Decimal,
    pub printed_opening: Option<(usize, String)>,
    pub opening_derived: bool,
    pub opening_provenance: Provenance,
    pub closing: Decimal,
    pub period_start: String,
    pub period_end: String,
    pub txns: Vec<Txn>,
}

fn body_rows(
    rows: &[Vec<String>],
    header_index: usize,
    columns: usize,
) -> Result<Vec<(usize, &[String])>, Failure> {
    let mut out = Vec::new();
    for (j, row) in rows.iter().enumerate().skip(header_index + 1) {
        let n = j + 1;
        if row.iter().all(|c| c.trim().is_empty()) {
            continue;
        }
        if row.len() < columns {
            return Err(refuse(
                Code::ParseError,
                format!("row {n}: expected {columns} columns, got {}", row.len()),
            ));
        }
        out.push((n, row.as_slice()));
    }
    if out.is_empty() {
        return Err(refuse(Code::ParseError, "no data rows"));
    }
    Ok(out)
}

fn printed_opening(n: usize, row: &[String], idx: &Cols) -> Result<Option<Decimal>, Failure> {
    let (Some(&balance_col), Some(&desc_col)) = (idx.get("balance"), idx.get("desc")) else {
        return Ok(None);
    };
    if !opening_row_matches(&row[desc_col]) {
        return Ok(None);
    }
    let amounts_present = ["debit", "credit", "amount"]
        .iter()
        .filter_map(|role| idx.get(role))
        .any(|&i| !row[i].trim().is_empty());
    if amounts_present {
        return Ok(None);
    }
    let raw = row[balance_col].trim();
    if raw.is_empty() {
        return Ok(None);
    }
    to_dec(raw, &format!("row {n} balance"), false, true).map(Some)
}

struct Opening<'a> {
    rows: Vec<(usize, &'a [String])>,
    value: Option<Decimal>,
    printed: Option<(usize, String)>,
}

fn opening_for<'a>(
    body: Vec<(usize, &'a [String])>,
    idx: &Cols,
    p: &Params,
) -> Result<Opening<'a>, Failure> {
    let (first_n, first) = body[0];
    match printed_opening(first_n, first, idx)? {
        None => {
            if p.opening.is_none() && !p.allow_derived_opening {
                return Err(refuse(
                    Code::ParseError,
                    format!(
                        "statement has no stated opening balance; supply --opening to check the arithmetic ({OPENING_NOT_EVIDENCE})"
                    ),
                ));
            }
            Ok(Opening {
                rows: body,
                value: p.opening,
                printed: None,
            })
        }
        Some(printed) => {
            if let Some(supplied) = p.opening {
                if supplied != printed {
                    return Err(refuse(
                        Code::ParseError,
                        format!("supplied opening balance differs from the one printed on row {first_n}"),
                    ));
                }
            }
            let rest: Vec<(usize, &[String])> = body.into_iter().skip(1).collect();
            if rest.is_empty() {
                return Err(refuse(
                    Code::ParseError,
                    "no transactions after the opening balance",
                ));
            }
            Ok(Opening {
                rows: rest,
                value: Some(printed),
                printed: Some((first_n, first[idx["balance"]].trim().to_owned())),
            })
        }
    }
}

fn currency_of(hs: &[String], rows: &[&[String]], p: &Params) -> Result<String, Failure> {
    let cur = if let Some(i) = hs.iter().position(|h| h == "currency") {
        let values: BTreeSet<String> = rows
            .iter()
            .filter_map(|r| r.get(i))
            .map(|v| v.trim().to_uppercase())
            .filter(|v| !v.is_empty())
            .collect();
        if values.len() != 1 {
            let listed: Vec<String> = values.iter().map(|v| format!("{v:?}")).collect();
            return Err(refuse(
                Code::ParseError,
                format!("expected one currency, found [{}]", listed.join(", ")),
            ));
        }
        values.into_iter().next().unwrap_or_default()
    } else if let Some(c) = &p.currency {
        c.to_uppercase()
    } else {
        return Err(refuse(
            Code::ParseError,
            "currency not in file; supply --currency",
        ));
    };
    exponent_of(&cur)?;
    Ok(cur)
}

fn parse_records(
    rest: &[(usize, &[String])],
    idx: &Cols,
    order: &str,
    signed: bool,
) -> Result<Vec<Rec>, Failure> {
    let mut recs = Vec::with_capacity(rest.len());
    for &(n, row) in rest {
        let g = |role: &str| -> String {
            idx.get(role)
                .map(|&i| row[i].trim().to_owned())
                .unwrap_or_default()
        };
        let date_raw = g("date");
        if signed {
            let amount_raw = g("amount");
            let amount = to_dec(&amount_raw, &format!("row {n} amount"), false, false)?;
            if amount.is_zero() {
                return Err(refuse(Code::ParseError, format!("row {n}: zero amount")));
            }
            let date = to_date(&date_raw, &format!("row {n}"), order)?;
            let balance_raw = g("balance");
            let balance = to_dec(&balance_raw, &format!("row {n} balance"), false, true)?;
            recs.push(Rec {
                row: n,
                date,
                credit: amount > Decimal::ZERO,
                amount: amount.abs(),
                balance,
                description: g("desc"),
                reference: None,
                raw: RawCells {
                    date: date_raw,
                    amount: amount_raw,
                    balance: balance_raw,
                },
            });
        } else {
            let debit_raw = g("debit");
            let credit_raw = g("credit");
            let debit = to_dec(&debit_raw, &format!("row {n} debit"), true, false)?;
            let credit = to_dec(&credit_raw, &format!("row {n} credit"), true, false)?;
            let both = !debit.is_zero() && !credit.is_zero();
            let neither = debit.is_zero() && credit.is_zero();
            if both || neither || debit < Decimal::ZERO || credit < Decimal::ZERO {
                return Err(refuse(
                    Code::ParseError,
                    format!("row {n}: need exactly one positive debit or credit"),
                ));
            }
            let date = to_date(&date_raw, &format!("row {n}"), order)?;
            let balance_raw = g("balance");
            let balance = to_dec(&balance_raw, &format!("row {n} balance"), false, true)?;
            let reference = Some(g("ref")).filter(|r| !r.is_empty());
            let amount_raw = if credit.is_zero() {
                debit_raw
            } else {
                credit_raw
            };
            recs.push(Rec {
                row: n,
                date,
                credit: !credit.is_zero(),
                amount: if credit.is_zero() { debit } else { credit },
                balance,
                description: g("desc"),
                reference,
                raw: RawCells {
                    date: date_raw,
                    amount: amount_raw,
                    balance: balance_raw,
                },
            });
        }
    }
    Ok(recs)
}

fn build_statement(
    mut recs: Vec<Rec>,
    currency: String,
    account_number: Option<String>,
    opening: Option<Decimal>,
    printed: Option<(usize, String)>,
) -> Result<Statement, Failure> {
    if recs[0].date > recs[recs.len() - 1].date {
        recs.reverse();
    }
    let derived = opening.is_none();
    let opening_value = match opening {
        Some(v) => v,
        None => {
            let first = &recs[0];
            first.balance
                - if first.credit {
                    first.amount
                } else {
                    -first.amount
                }
        }
    };
    let opening_provenance = if derived {
        Provenance::DeterministicallyDerived
    } else if printed.is_some() {
        Provenance::SourceObserved
    } else {
        Provenance::CallerSupplied
    };
    let last = &recs[recs.len() - 1];
    let closing = last.balance;
    let period_start = recs[0].date.clone();
    let period_end = last.date.clone();
    let txns = recs
        .into_iter()
        .enumerate()
        .map(|(k, r)| Txn {
            id: format!("txn-{:05}", k + 1),
            row: r.row,
            date: r.date,
            credit: r.credit,
            amount: r.amount,
            balance_after: r.balance,
            description: r.description,
            reference: r.reference,
            raw: r.raw,
        })
        .collect();
    Ok(Statement {
        account_number,
        currency,
        opening: opening_value,
        printed_opening: printed,
        opening_derived: derived,
        opening_provenance,
        closing,
        period_start,
        period_end,
        txns,
    })
}

pub fn parse_bank(
    rows: &[Vec<String>],
    header_index: usize,
    hs: &[String],
    layout: &str,
    p: &Params,
) -> Result<Statement, Failure> {
    let signed = layout == BANK_CSV_SIGNED;
    let idx = if signed {
        signed_bank_cols(hs).ok_or_else(|| {
            refuse(
                Code::UnknownLayout,
                "ambiguous amount columns: need exactly one signed amount column",
            )
        })?
    } else {
        bank_cols(hs)
    };
    let body = body_rows(rows, header_index, hs.len())?;
    let opening = opening_for(body, &idx, p)?;
    let rest_refs: Vec<&[String]> = opening.rows.iter().map(|(_, r)| *r).collect();
    let currency = currency_of(hs, &rest_refs, p)?;
    let date_col = idx.get("date").copied().unwrap_or(0);
    let raws: Vec<&str> = rest_refs.iter().map(|r| r[date_col].as_str()).collect();
    let order = resolve_date_order(&raws, p.date_order.as_deref(), "date column")?;
    let recs = parse_records(&opening.rows, &idx, &order, signed)?;
    build_statement(
        recs,
        currency,
        p.account.clone(),
        opening.value,
        opening.printed,
    )
}
