import pytest

from openbooks.verify.viterbi_chain import MAX_I64, MIN_I64, solve


def test_dead_end_is_pruned_and_duplicates_are_one_value():
    assert solve([[100], [110, 90], [95]], [[10, -10], [5, 5]]) == {
        "status": "verified", "balances": [100, 90, 95], "deltas": [-10, 5],
    }


def test_offsetting_paths_rejoin_before_final_anchor():
    assert solve([[100], [110, 90], [100], [105]], [[10, -10], [-10, 10], [5]]) == {
        "status": "refused", "code": "AMBIGUOUS_VALUE", "rows": [0, 1],
    }


def test_conflict_spans_reachable_prefix_since_fixed_balance():
    assert solve([[1], [2], [3, 4], [5]], [[1], [1], [1]]) == {
        "status": "refused", "code": "BALANCE_MISMATCH", "rows": [1, 2],
    }


@pytest.mark.parametrize("balances,deltas,code", [
    ([[1], [2]], [[]], "INVALID_EVIDENCE"),
    ([[1]], [[1]], "INVALID_EVIDENCE"),
    ([[1]], [], "INVALID_EVIDENCE"),
    ([[1], [2]], [[True]], "INVALID_EVIDENCE"),
    ([[1], [2]], [[1.0]], "INVALID_EVIDENCE"),
    ([[1, 2], [2]], [[1]], "AMBIGUOUS_VALUE"),
    ([[1], [2, 3]], [[1]], "AMBIGUOUS_VALUE"),
    ([[0], [MAX_I64 + 1]], [[0]], "INTEGER_OVERFLOW"),
    ([[MAX_I64], [MIN_I64]], [[1]], "INTEGER_OVERFLOW"),
    ([[MIN_I64], [MAX_I64]], [[-1]], "INTEGER_OVERFLOW"),
    ([[0], [1]], [[1] * 6], "RESOURCE_LIMIT"),
])
def test_refusals(balances, deltas, code):
    result = solve(balances, deltas)
    assert result["status"] == "refused"
    assert result["code"] == code


def test_long_chain_is_iterative():
    result = solve([[i] for i in range(5001)], [[1]] * 5000)
    assert result["balances"] == list(range(5001))


def test_two_rows_match_exhaustive_oracle():
    from itertools import product

    options = [[-1], [0], [1], [-1, 0], [-1, 1], [0, 1], [-1, 0, 1]]
    for opening, closing in product(range(-1, 2), repeat=2):
        for mid, left, right in product(options, repeat=3):
            paths = [(x, d, e) for x, d, e in product(mid, left, right)
                     if opening + d == x and x + e == closing]
            result = solve([[opening], mid, [closing]], [left, right])
            if len(paths) == 1:
                x, d, e = paths[0]
                assert result == {"status": "verified", "balances": [opening, x, closing],
                                  "deltas": [d, e]}
            else:
                assert result["status"] == "refused"
                assert result["code"] == ("AMBIGUOUS_VALUE" if paths else "BALANCE_MISMATCH")
