"""Exact observed-value chains. The caller verifies source, roles and completeness."""

from .mcs_localizer import conflict_rows

MIN_I64 = -(1 << 63)
MAX_I64 = (1 << 63) - 1
MAX_ROWS = 100_000
MAX_VALUES = 5


def _refuse(code: str, rows: list[int]) -> dict:
    return {"status": "refused", "code": code, "rows": rows}


def solve(balances: list[list[int]], deltas: list[list[int]]) -> dict:
    """Find a unique numeric path without breaking ties by provider or score.

    Forward states retain reachable balances. A backward pass from the printed
    final anchor discards dead ends. More than one surviving edge at any step
    proves at least two complete assignments, even if they rejoin immediately.
    """
    if not isinstance(balances, list) or not isinstance(deltas, list):
        return _refuse("INVALID_EVIDENCE", [])
    n = len(deltas)
    if n > MAX_ROWS:
        return _refuse("RESOURCE_LIMIT", [])
    if not n or len(balances) != n + 1:
        return _refuse("INVALID_EVIDENCE", [])
    for cells in (balances, deltas):
        for i, values in enumerate(cells):
            if not isinstance(values, list) or not values:
                return _refuse("INVALID_EVIDENCE", [min(i, n - 1)])
            if len(values) > MAX_VALUES:
                return _refuse("RESOURCE_LIMIT", [min(i, n - 1)])
            for value in values:
                if type(value) is not int:
                    return _refuse("INVALID_EVIDENCE", [min(i, n - 1)])
                if not MIN_I64 <= value <= MAX_I64:
                    return _refuse("INTEGER_OVERFLOW", [min(i, n - 1)])
    for i in (0, n):
        if len(set(balances[i])) > 1:
            return _refuse("AMBIGUOUS_VALUE", [min(i, n - 1)])

    reachable = [{balances[0][0]}]
    for i, options in enumerate(deltas):
        following = set()
        for start in reachable[-1]:
            for delta in options:
                end = start + delta
                if not MIN_I64 <= end <= MAX_I64:
                    return _refuse("INTEGER_OVERFLOW", [i])
                if end in balances[i + 1]:
                    following.add(end)
        if not following:
            return _refuse("BALANCE_MISMATCH", conflict_rows(balances, i))
        reachable.append(following)

    live = reachable[-1]
    path = [balances[-1][0]]
    amounts = []
    ambiguous = []
    for i in range(n - 1, -1, -1):
        edges = {(start, delta) for start in reachable[i] for delta in deltas[i]
                 if start + delta in live}
        if len(edges) > 1:
            ambiguous.append(i)
        else:
            start, delta = next(iter(edges))
            path.append(start)
            amounts.append(delta)
        live = {start for start, _ in edges}
    if ambiguous:
        return _refuse("AMBIGUOUS_VALUE", ambiguous[::-1])
    return {"status": "verified", "balances": path[::-1], "deltas": amounts[::-1]}
