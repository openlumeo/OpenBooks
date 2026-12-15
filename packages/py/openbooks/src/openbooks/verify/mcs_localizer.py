"""Conflict witnesses for the chain slice. No minimal correction set claim."""


def conflict_rows(balances: list[list[int]], failed: int) -> list[int]:
    """Return the infeasible segment since the nearest fixed balance.

    The caller reached that balance but exhausted every path by 'failed'.
    Any cell in this segment, including either boundary, may need review.
    """
    first = failed
    while first and len(set(balances[first])) > 1:
        first -= 1
    return list(range(first, failed + 1))
