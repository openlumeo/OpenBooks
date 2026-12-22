use std::collections::BTreeMap;
use std::sync::LazyLock;

use regex::Regex;

use crate::csvread::read_rows;
use crate::error::{refuse, Code, Failure};

pub const HEADER_SCAN_ROWS: usize = 30;

pub const BANK_CSV: &str = "bank_csv.v1";
pub const BANK_CSV_SIGNED: &str = "bank_csv_signed.v1";

const BANK_DATE: &[&str] = &[
    "txn_date",
    "transaction_date",
    "value_date",
    "posting_date",
    "date",
];
const BANK_DESC: &[&str] = &[
    "description",
    "narration",
    "particulars",
    "transaction_remarks",
    "details",
];
const BANK_DEBIT: &[&str] = &[
    "debit",
    "withdrawal",
    "withdrawals",
    "withdrawal_amt",
    "debit_amount",
    "dr",
];
const BANK_CREDIT: &[&str] = &[
    "credit",
    "deposit",
    "deposits",
    "deposit_amt",
    "credit_amount",
    "cr",
];
const BANK_BALANCE: &[&str] = &["balance", "closing_balance", "running_balance"];
const BANK_REF: &[&str] = &["ref_no", "reference", "chq_ref_no", "utr", "cheque_no"];
const SIGNED_AMOUNT: &[&str] = &["amount", "amt", "transaction_amount", "signed_amount"];
const DIRECTION_HEADERS: &[&str] = &[
    "type",
    "dr_cr",
    "drcr",
    "cr_dr",
    "crdr",
    "indicator",
    "debit_credit",
    "direction",
    "txn_type",
    "transaction_type",
];

const OPENING_ROW: &str = r"(?i)opening balance|balance brought forward|balance b/?f|opening bal";

static OPENING: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(OPENING_ROW).expect("static pattern"));
static MT940_TAG: LazyLock<[Regex; 3]> = LazyLock::new(|| {
    [
        Regex::new(r"(?m)^:20:").expect("static pattern"),
        Regex::new(r"(?m)^:60[FM]:").expect("static pattern"),
        Regex::new(r"(?m)^:62[FM]:").expect("static pattern"),
    ]
});
static CAMT053: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"<(\w+:)?BkToCstmrStmt[\s>]").expect("static pattern"));

pub fn norm(header: &str) -> String {
    let lowered = header.trim().to_lowercase();
    let mut out = String::new();
    let mut pending_sep = false;
    for c in lowered.chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            if pending_sep && !out.is_empty() {
                out.push('_');
            }
            pending_sep = false;
            out.push(c);
        } else {
            pending_sep = true;
        }
    }
    out
}

pub fn bank_cols(hs: &[String]) -> BTreeMap<&'static str, usize> {
    let roles: [(&'static str, &[&str]); 6] = [
        ("date", BANK_DATE),
        ("desc", BANK_DESC),
        ("debit", BANK_DEBIT),
        ("credit", BANK_CREDIT),
        ("balance", BANK_BALANCE),
        ("ref", BANK_REF),
    ];
    let mut out = BTreeMap::new();
    for (role, names) in roles {
        if let Some(name) = names.iter().find(|n| hs.iter().any(|h| h == *n)) {
            if let Some(i) = hs.iter().position(|h| h == name) {
                out.insert(role, i);
            }
        }
    }
    out
}

pub fn signed_bank_cols(hs: &[String]) -> Option<BTreeMap<&'static str, usize>> {
    let hinted = |names: &[&str]| names.iter().any(|n| hs.iter().any(|h| h == n));
    if hinted(BANK_DEBIT) || hinted(BANK_CREDIT) || hinted(DIRECTION_HEADERS) {
        return None;
    }
    let roles: [(&'static str, &[&str]); 4] = [
        ("date", BANK_DATE),
        ("desc", BANK_DESC),
        ("amount", SIGNED_AMOUNT),
        ("balance", BANK_BALANCE),
    ];
    let mut found = BTreeMap::new();
    for (role, names) in roles {
        let hits: Vec<usize> = hs
            .iter()
            .enumerate()
            .filter(|(_, h)| names.contains(&h.as_str()))
            .map(|(i, _)| i)
            .collect();
        if hits.len() != 1 {
            return None;
        }
        found.insert(role, hits[0]);
    }
    Some(found)
}

fn layout_matches(id: &str, hs: &[String]) -> bool {
    let has = |names: &[&str]| names.iter().all(|n| hs.iter().any(|h| h == n));
    match id {
        BANK_CSV => {
            let cols = bank_cols(hs);
            ["date", "desc", "debit", "credit", "balance"]
                .iter()
                .all(|r| cols.contains_key(r))
        }
        BANK_CSV_SIGNED => signed_bank_cols(hs).is_some(),
        "stripe_balance.v1" => has(&[
            "balance_transaction_id",
            "created",
            "currency",
            "gross",
            "fee",
            "net",
        ]),
        "razorpay_settlement.v1" => has(&[
            "entity_id",
            "type",
            "debit",
            "credit",
            "amount",
            "fee",
            "tax",
            "settlement_id",
        ]),
        "paypal_activity.v1" => has(&[
            "date",
            "type",
            "status",
            "currency",
            "gross",
            "fee",
            "net",
            "transaction_id",
        ]),
        "wise_statement.v1" => has(&[
            "transferwise_id",
            "date",
            "amount",
            "currency",
            "description",
            "running_balance",
        ]),
        "form_1099b.v1" => has(&[
            "description",
            "date_acquired",
            "date_sold",
            "proceeds",
            "cost_basis",
            "gain_loss",
        ]),
        "tds_26as.v1" => has(&[
            "deductor_name",
            "tan",
            "section",
            "transaction_date",
            "amount_paid_credited",
            "tax_deducted",
            "tds_deposited",
        ]),
        "ais.v1" => has(&[
            "information_category",
            "information_description",
            "source",
            "reported_value",
        ]),
        "fira.v1" => has(&[
            "fira_no",
            "date",
            "currency",
            "foreign_amount",
            "exchange_rate",
            "inr_amount",
        ]),
        "trial_balance.v1" => has(&["account", "debit", "credit"]),
        _ => false,
    }
}

const LAYOUT_ORDER: &[&str] = &[
    "stripe_balance.v1",
    "razorpay_settlement.v1",
    "paypal_activity.v1",
    "wise_statement.v1",
    "form_1099b.v1",
    "tds_26as.v1",
    "ais.v1",
    "fira.v1",
    BANK_CSV,
    BANK_CSV_SIGNED,
    "trial_balance.v1",
];

pub struct Header {
    pub index: usize,
    pub layout: &'static str,
    pub names: Vec<String>,
}

pub fn find_header(rows: &[Vec<String>]) -> Option<Header> {
    for (index, row) in rows.iter().take(HEADER_SCAN_ROWS).enumerate() {
        let names: Vec<String> = row.iter().map(|c| norm(c)).collect();
        for id in LAYOUT_ORDER {
            if layout_matches(id, &names) {
                return Some(Header {
                    index,
                    layout: id,
                    names,
                });
            }
        }
    }
    None
}

pub struct Detected {
    pub format: &'static str,
    pub layout: &'static str,
    pub rows: Vec<Vec<String>>,
    pub header: Header,
}

pub fn detect(text: &str) -> Result<Detected, Failure> {
    if is_ofx(text) {
        return Err(Failure::NotPorted("OFX statements".to_owned()));
    }
    if MT940_TAG.iter().all(|r| r.is_match(text)) {
        return Err(Failure::NotPorted("MT940 statements".to_owned()));
    }
    if CAMT053.is_match(&text.chars().take(8000).collect::<String>()) {
        return Err(Failure::NotPorted("camt.053 statements".to_owned()));
    }
    for delimiter in [',', ';', '\t'] {
        let rows = read_rows(text, delimiter)?;
        if let Some(header) = find_header(&rows) {
            return Ok(Detected {
                format: "csv",
                layout: header.layout,
                rows,
                header,
            });
        }
    }
    Err(refuse(
        Code::UnknownLayout,
        "no known layout matches this file",
    ))
}

fn is_ofx(text: &str) -> bool {
    let head: String = text.chars().take(400).collect::<String>().to_uppercase();
    head.contains("<OFX") || head.contains("OFXHEADER")
}

pub fn opening_row_matches(description: &str) -> bool {
    OPENING.is_match(description)
}
