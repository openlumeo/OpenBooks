use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Code {
    UnknownLayout,
    UnsupportedInput,
    AmbiguousDate,
    ParseError,
    BalanceMismatch,
    LowConfidence,
    OutputInvalid,
}

impl Code {
    pub fn as_str(self) -> &'static str {
        match self {
            Code::UnknownLayout => "UNKNOWN_LAYOUT",
            Code::UnsupportedInput => "UNSUPPORTED_INPUT",
            Code::AmbiguousDate => "AMBIGUOUS_DATE",
            Code::ParseError => "PARSE_ERROR",
            Code::BalanceMismatch => "BALANCE_MISMATCH",
            Code::LowConfidence => "LOW_CONFIDENCE",
            Code::OutputInvalid => "OUTPUT_INVALID",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refusal {
    pub code: Code,
    pub message: String,
}

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code.as_str(), self.message)
    }
}

impl std::error::Error for Refusal {}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Failure {
    Refused(Refusal),
    NotPorted(String),
}

impl fmt::Display for Failure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Failure::Refused(r) => write!(f, "{r}"),
            Failure::NotPorted(what) => write!(f, "not ported to the native engine yet: {what}"),
        }
    }
}

impl std::error::Error for Failure {}

pub fn refuse(code: Code, message: impl Into<String>) -> Failure {
    Failure::Refused(Refusal {
        code,
        message: message.into(),
    })
}
