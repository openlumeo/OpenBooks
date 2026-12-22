use std::collections::HashSet;

use rust_decimal::Decimal;
use serde_json::{json, Value};

use crate::bank::Statement;
use crate::error::{refuse, Code, Failure};
use crate::money::amount_str;

pub const OPENING_NOT_EVIDENCE: &str = "a supplied or derived opening balance is checked but is not independent evidence; to release, use a statement that prints its opening balance";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Provenance {
    SourceObserved,
    CallerSupplied,
    DeterministicallyDerived,
    ModelPredicted,
    ExternallyVerified,
}

impl Provenance {
    pub fn as_str(self) -> &'static str {
        match self {
            Provenance::SourceObserved => "SOURCE_OBSERVED",
            Provenance::CallerSupplied => "CALLER_SUPPLIED",
            Provenance::DeterministicallyDerived => "DETERMINISTICALLY_DERIVED",
            Provenance::ModelPredicted => "MODEL_PREDICTED",
            Provenance::ExternallyVerified => "EXTERNALLY_VERIFIED",
        }
    }

    pub fn is_independent(self) -> bool {
        matches!(
            self,
            Provenance::SourceObserved | Provenance::ExternallyVerified
        )
    }
}

pub fn weakest(operands: &[Provenance]) -> Provenance {
    operands
        .iter()
        .copied()
        .find(|p| !p.is_independent())
        .unwrap_or_else(|| {
            operands
                .first()
                .copied()
                .unwrap_or(Provenance::SourceObserved)
        })
}

pub struct Assertion {
    pub rule: String,
    pub expected: String,
    pub computed: String,
    pub passed: bool,
    pub independent: bool,
    pub provenance: Provenance,
}

#[derive(Default)]
pub struct Assertions {
    list: Vec<Assertion>,
    seen: HashSet<(String, String, String, bool, Provenance)>,
}

impl Assertions {
    fn add(
        &mut self,
        rule: String,
        expected: String,
        computed: String,
        independent: bool,
        provenance: Provenance,
    ) -> Result<(), Failure> {
        if provenance.is_independent() != independent {
            return Err(refuse(
                Code::ParseError,
                format!(
                    "internal: {rule}: independence contradicts provenance {}",
                    provenance.as_str()
                ),
            ));
        }
        let key = (
            rule.clone(),
            expected.clone(),
            computed.clone(),
            independent,
            provenance,
        );
        if !self.seen.insert(key) {
            return Ok(());
        }
        let passed = expected == computed;
        self.list.push(Assertion {
            rule,
            expected,
            computed,
            passed,
            independent,
            provenance,
        });
        Ok(())
    }

    pub fn to_json(&self) -> Value {
        Value::Array(
            self.list
                .iter()
                .enumerate()
                .map(|(i, a)| {
                    json!({
                        "id": format!("A{}", i + 1),
                        "rule": a.rule,
                        "expected": a.expected,
                        "computed": a.computed,
                        "passed": a.passed,
                        "independent": a.independent,
                        "provenance": a.provenance.as_str(),
                    })
                })
                .collect(),
        )
    }

    fn any_independent(&self) -> bool {
        self.list.iter().any(|a| a.independent)
    }
}

pub struct Coverage {
    pub transactions: usize,
    pub covered: usize,
    pub independent_covered: usize,
}

impl Coverage {
    pub fn to_json(&self) -> Value {
        json!({
            "transactions": self.transactions,
            "covered_transactions": self.covered,
            "independent_covered": self.independent_covered,
            "conditional_transactions": self.covered - self.independent_covered,
        })
    }
}

fn transition_provenances(statement: &Statement) -> Vec<Provenance> {
    (0..statement.txns.len())
        .map(|i| {
            let previous = if i == 0 {
                statement.opening_provenance
            } else {
                Provenance::SourceObserved
            };
            weakest(&[previous, Provenance::SourceObserved])
        })
        .collect()
}

fn sum_provenance(statement: &Statement) -> Provenance {
    weakest(&[statement.opening_provenance, Provenance::SourceObserved])
}

pub fn run_gate(statement: &Statement) -> Result<Assertions, Failure> {
    let mut assertions = Assertions::default();
    let cur = statement.currency.as_str();
    let signed: Vec<Decimal> = statement
        .txns
        .iter()
        .map(|t| if t.credit { t.amount } else { -t.amount })
        .collect();
    let total = signed.iter().fold(statement.opening, |acc, s| acc + s);
    let sum_prov = sum_provenance(statement);
    assertions.add(
        "batch-1: opening + sum(txns) = closing".to_owned(),
        amount_str(statement.closing, cur)?,
        amount_str(total, cur)?,
        sum_prov.is_independent(),
        sum_prov,
    )?;

    let n = statement.txns.len();
    let mut previous = Vec::with_capacity(n);
    previous.push(statement.opening);
    previous.extend(statement.txns[..n - 1].iter().map(|t| t.balance_after));
    let ok = previous
        .iter()
        .zip(signed.iter())
        .zip(statement.txns.iter())
        .filter(|((prev, s), t)| **prev + **s == t.balance_after)
        .count();
    let provenances = transition_provenances(statement);
    let independent = provenances.iter().all(|p| p.is_independent());
    let weak = provenances
        .iter()
        .copied()
        .find(|p| !p.is_independent())
        .unwrap_or_else(|| {
            provenances
                .first()
                .copied()
                .unwrap_or(Provenance::SourceObserved)
        });
    assertions.add(
        "batch-1: running balance ties on every row".to_owned(),
        format!("{n} rows"),
        format!("{ok} rows"),
        independent,
        if independent {
            Provenance::SourceObserved
        } else {
            weak
        },
    )?;
    Ok(assertions)
}

pub fn coverage(statement: &Statement) -> Coverage {
    let n = statement.txns.len();
    let independent_covered = if sum_provenance(statement).is_independent() {
        n
    } else {
        transition_provenances(statement)
            .iter()
            .filter(|p| p.is_independent())
            .count()
    };
    Coverage {
        transactions: n,
        covered: n,
        independent_covered,
    }
}

pub fn require_balance(
    statement: &Statement,
    assertions: &Assertions,
) -> Result<&'static str, Failure> {
    let failed: Vec<String> = assertions
        .list
        .iter()
        .filter(|a| !a.passed)
        .map(|a| format!("{} (expected {}, got {})", a.rule, a.expected, a.computed))
        .collect();
    if !failed.is_empty() {
        return Err(refuse(Code::BalanceMismatch, failed.join("; ")));
    }
    let cov = coverage(statement);
    if cov.independent_covered == cov.transactions && assertions.any_independent() {
        return Ok("independent");
    }
    let missing = cov.transactions - cov.independent_covered;
    let none_independent = if assertions.any_independent() {
        ""
    } else {
        "; no independent balance evidence in this file"
    };
    let weak_opening = !statement.opening_provenance.is_independent();
    let advice = if weak_opening {
        format!(". Note: {OPENING_NOT_EVIDENCE}")
    } else {
        String::new()
    };
    Err(refuse(
        Code::BalanceMismatch,
        format!(
            "insufficient independent evidence: {missing} of {} transactions lack independent coverage{none_independent}{advice}",
            cov.transactions
        ),
    ))
}
