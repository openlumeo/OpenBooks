use std::collections::HashMap;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AmountRole {
    Debit,
    Credit,
    Balance,
}

#[derive(Clone, Debug)]
pub struct BalanceRow {
    pub values: Vec<i128>,
    pub allowed: Vec<Vec<AmountRole>>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BalanceError {
    InvalidRow,
    NoUniqueChain,
}

#[derive(Clone, Copy)]
struct State {
    paths: u8,
    previous: Option<Option<i128>>,
    roles: [AmountRole; 2],
    len: usize,
}

/// Resolve model-supported amount roles using checked minor-unit arithmetic.
pub fn resolve_unique_chain(
    rows: &[BalanceRow],
    opening: Option<i128>,
    closing: Option<i128>,
) -> Result<Vec<Vec<AmountRole>>, BalanceError> {
    let mut frontier = HashMap::from([(
        opening,
        State {
            paths: 1,
            previous: None,
            roles: [AmountRole::Balance; 2],
            len: 0,
        },
    )]);
    let mut layers = Vec::with_capacity(rows.len());

    for row in rows {
        if row.values.is_empty()
            || row.values.len() > 2
            || row.allowed.len() != row.values.len()
            || row.allowed.iter().any(Vec::is_empty)
        {
            return Err(BalanceError::InvalidRow);
        }
        let mut next: HashMap<Option<i128>, State> = HashMap::new();
        for (&previous, state) in &frontier {
            let mut roles = [AmountRole::Balance; 2];
            enumerate_row(row, 0, &mut roles, &mut |assignment| {
                let balance_index = assignment[..row.values.len()]
                    .iter()
                    .position(|role| *role == AmountRole::Balance);
                let Some(balance_index) = balance_index else {
                    return Ok(());
                };
                if assignment[..row.values.len()]
                    .iter()
                    .filter(|role| **role == AmountRole::Balance)
                    .count()
                    != 1
                {
                    return Ok(());
                }
                let mut change = 0_i128;
                for (index, role) in assignment[..row.values.len()].iter().enumerate() {
                    let amount = row.values[index]
                        .checked_abs()
                        .ok_or(BalanceError::InvalidRow)?;
                    match role {
                        AmountRole::Debit => {
                            change = change.checked_sub(amount).ok_or(BalanceError::InvalidRow)?;
                        }
                        AmountRole::Credit => {
                            change = change.checked_add(amount).ok_or(BalanceError::InvalidRow)?;
                        }
                        AmountRole::Balance => {}
                    }
                }
                let balance = row.values[balance_index];
                let expected_previous = balance
                    .checked_sub(change)
                    .ok_or(BalanceError::InvalidRow)?;
                if previous.is_some_and(|value| value != expected_previous) {
                    return Ok(());
                }
                let entry = next.entry(Some(balance)).or_insert(State {
                    paths: 0,
                    previous: Some(previous),
                    roles: *assignment,
                    len: row.values.len(),
                });
                entry.paths = entry.paths.saturating_add(state.paths).min(2);
                Ok(())
            })?;
        }
        if next.is_empty() {
            return Err(BalanceError::NoUniqueChain);
        }
        layers.push(next.clone());
        frontier = next;
    }

    let ends: Vec<_> = frontier
        .iter()
        .filter(|(balance, _)| closing.is_none_or(|expected| **balance == Some(expected)))
        .collect();
    if ends
        .iter()
        .map(|(_, state)| state.paths as usize)
        .sum::<usize>()
        != 1
    {
        return Err(BalanceError::NoUniqueChain);
    }

    let mut balance = *ends[0].0;
    let mut result = Vec::with_capacity(rows.len());
    for (index, layer) in layers.iter().enumerate().rev() {
        let state = layer.get(&balance).ok_or(BalanceError::NoUniqueChain)?;
        result.push(state.roles[..state.len].to_vec());
        if index == 0 {
            break;
        }
        balance = state.previous.flatten();
    }
    if result.len() != rows.len() {
        return Err(BalanceError::NoUniqueChain);
    }
    result.reverse();
    Ok(result)
}

fn enumerate_row(
    row: &BalanceRow,
    index: usize,
    current: &mut [AmountRole; 2],
    visit: &mut impl FnMut(&[AmountRole; 2]) -> Result<(), BalanceError>,
) -> Result<(), BalanceError> {
    if index == row.values.len() {
        return visit(current);
    }
    for &role in &row.allowed[index] {
        current[index] = role;
        enumerate_row(row, index + 1, current, visit)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(values: &[i128], allowed: &[&[AmountRole]]) -> BalanceRow {
        BalanceRow {
            values: values.to_vec(),
            allowed: allowed.iter().map(|roles| roles.to_vec()).collect(),
        }
    }

    #[test]
    fn resolves_unique_debit_and_credit_chain() {
        let rows = [
            row(
                &[25, 75],
                &[
                    &[AmountRole::Debit, AmountRole::Balance],
                    &[AmountRole::Balance, AmountRole::Credit],
                ],
            ),
            row(
                &[40, 115],
                &[
                    &[AmountRole::Credit, AmountRole::Balance],
                    &[AmountRole::Balance, AmountRole::Credit],
                ],
            ),
        ];
        let result = resolve_unique_chain(&rows, Some(100), Some(115)).unwrap();
        assert_eq!(result[0], [AmountRole::Debit, AmountRole::Balance]);
        assert_eq!(result[1], [AmountRole::Credit, AmountRole::Balance]);
    }

    #[test]
    fn unknown_opening_still_requires_a_unique_closing_chain() {
        let rows = [row(
            &[10, 110],
            &[
                &[AmountRole::Debit, AmountRole::Balance],
                &[AmountRole::Balance, AmountRole::Credit],
            ],
        )];
        assert!(resolve_unique_chain(&rows, None, Some(110)).is_ok());
        assert_eq!(
            resolve_unique_chain(&rows, None, None),
            Err(BalanceError::NoUniqueChain)
        );
    }

    #[test]
    fn tampered_closing_balance_does_not_resolve() {
        let rows = [row(
            &[10, 90],
            &[
                &[AmountRole::Debit, AmountRole::Balance],
                &[AmountRole::Balance, AmountRole::Debit],
            ],
        )];
        assert_eq!(
            resolve_unique_chain(&rows, Some(100), Some(91)),
            Err(BalanceError::NoUniqueChain)
        );
    }

    #[test]
    fn closing_balance_can_break_an_otherwise_ambiguous_single_row() {
        let rows = [row(
            &[10, 90],
            &[
                &[AmountRole::Debit, AmountRole::Balance],
                &[AmountRole::Balance, AmountRole::Credit],
            ],
        )];
        assert_eq!(
            resolve_unique_chain(&rows, None, Some(90)).unwrap(),
            [vec![AmountRole::Debit, AmountRole::Balance]]
        );
        assert_eq!(
            resolve_unique_chain(&rows, None, None),
            Err(BalanceError::NoUniqueChain)
        );
    }

    #[test]
    fn converging_role_paths_remain_ambiguous() {
        let rows = [row(
            &[10, 10],
            &[
                &[AmountRole::Debit, AmountRole::Credit],
                &[AmountRole::Balance],
            ],
        )];
        assert_eq!(
            resolve_unique_chain(&rows, None, Some(10)),
            Err(BalanceError::NoUniqueChain)
        );
    }

    #[test]
    fn arithmetic_overflow_is_rejected() {
        let rows = [row(
            &[i128::MIN, 1],
            &[&[AmountRole::Debit], &[AmountRole::Balance]],
        )];
        assert_eq!(
            resolve_unique_chain(&rows, None, None),
            Err(BalanceError::InvalidRow)
        );
    }
}
