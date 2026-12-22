use crate::error::{refuse, Code, Failure};

pub const FIELD_LIMIT: usize = 131_072;

#[derive(Clone, Copy, PartialEq, Eq)]
enum State {
    StartRecord,
    StartField,
    InField,
    InQuoted,
    QuoteInQuoted,
}

pub fn read_rows(text: &str, delimiter: char) -> Result<Vec<Vec<String>>, Failure> {
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut state = State::StartRecord;
    let not_readable = || {
        refuse(
            Code::ParseError,
            "the file is not readable as a table (field larger than field limit)",
        )
    };

    for c in text.chars() {
        if state == State::StartRecord {
            if c == '\n' {
                rows.push(Vec::new());
                continue;
            }
            state = State::StartField;
        }
        match state {
            State::StartRecord => {}
            State::StartField => {
                if c == '"' {
                    state = State::InQuoted;
                } else if c == delimiter {
                    row.push(std::mem::take(&mut field));
                } else if c == '\n' {
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                    state = State::StartRecord;
                } else {
                    field.push(c);
                    state = State::InField;
                }
            }
            State::InField => {
                if c == '\n' {
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                    state = State::StartRecord;
                } else if c == delimiter {
                    row.push(std::mem::take(&mut field));
                    state = State::StartField;
                } else {
                    field.push(c);
                }
            }
            State::InQuoted => {
                if c == '"' {
                    state = State::QuoteInQuoted;
                } else {
                    field.push(c);
                }
            }
            State::QuoteInQuoted => {
                if c == '"' {
                    field.push('"');
                    state = State::InQuoted;
                } else if c == delimiter {
                    row.push(std::mem::take(&mut field));
                    state = State::StartField;
                } else if c == '\n' {
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                    state = State::StartRecord;
                } else {
                    field.push(c);
                    state = State::InField;
                }
            }
        }
        if field.len() > FIELD_LIMIT {
            return Err(not_readable());
        }
    }
    if state != State::StartRecord {
        row.push(std::mem::take(&mut field));
        rows.push(std::mem::take(&mut row));
    }
    Ok(rows)
}
