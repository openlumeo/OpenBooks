import { findEngine, runFile } from "../../src/core/index.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Operations } from "../../src/mcp/operations.js";
import { ENGINE, released, resultOf } from "./helpers.js";

vi.mock("../../src/core/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/core/index.js")>()),
  runFile: vi.fn(),
  findEngine: vi.fn(),
}));

const runFileMock = vi.mocked(runFile);
const findEngineMock = vi.mocked(findEngine);

type Matched = { matched_by: string; left: { id: string }; right: { id: string } };
type LinkResult = { matched: Matched[]; unmatched_count: number };

interface Tx {
  id: string;
  amount: string;
  currency: string;
  date: string;
  reference: string;
}

const MAX_MATCHES = 50;

beforeEach(() => {
  runFileMock.mockReset();
  findEngineMock.mockReset();
  findEngineMock.mockResolvedValue(ENGINE);
});

function tx(id: string, amount: string, date: string, reference: string, currency = "USD"): Tx {
  return { id, amount, currency, date, reference };
}

async function linkFixtures(first: Tx[], second: Tx[]): Promise<LinkResult> {
  runFileMock
    .mockResolvedValueOnce(released("a.csv", { data: { accounts: [], transactions: first, batches: [] } }))
    .mockResolvedValueOnce(released("b.csv", { data: { accounts: [], transactions: second, batches: [] } }));
  const outcome = await new Operations().execute(
    [
      { id: "a", operation: "process_sample", arguments: {} },
      { id: "b", operation: "process_sample", arguments: {} },
      { id: "l", operation: "link_documents", arguments: { from_steps: ["a", "b"] } },
    ],
    { parallel: false },
  );
  return resultOf(outcome.steps?.[2] ?? {}) as unknown as LinkResult;
}

interface Row extends Tx {
  step: string;
}

function dayOf(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

function exhaustiveLink(rows: Row[]): LinkResult {
  const matched: Matched[] = [];
  const matchedIndices = new Set<number>();
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < rows.length; j += 1) {
      const left = rows[i]!;
      const right = rows[j]!;
      if (left.step === right.step) continue;
      if (left.amount !== right.amount || left.currency !== right.currency) continue;
      let reason: string | undefined;
      if (left.reference !== "" && left.reference === right.reference) reason = "ref";
      else if (Math.abs(dayOf(left.date) - dayOf(right.date)) <= 7) reason = "date";
      if (reason === undefined) continue;
      matchedIndices.add(i);
      matchedIndices.add(j);
      if (matched.length < MAX_MATCHES) matched.push({ matched_by: reason, left: { id: left.id }, right: { id: right.id } });
    }
  }
  return { matched, unmatched_count: rows.length - matchedIndices.size };
}

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

describe("link_documents", () => {
  it("pairs the same entries as an exhaustive comparison on a small fixture", async () => {
    const first = [tx("t1", "10", "2026-01-01", "r1"), tx("t2", "10", "2026-01-03", "x"), tx("t3", "20", "2026-01-02", "")];
    const second = [
      tx("u1", "10", "2026-03-01", "r1"),
      tx("u2", "10", "2026-01-05", ""),
      tx("u3", "20", "2026-01-20", ""),
      tx("u4", "10", "2026-01-01", "r1", "EUR"),
    ];
    const result = await linkFixtures(first, second);
    expect(result.matched.map((m) => [m.matched_by, m.left.id, m.right.id])).toEqual([
      ["ref", "t1", "u1"],
      ["date", "t1", "u2"],
      ["date", "t2", "u2"],
    ]);
    expect(result.unmatched_count).toBe(3);
  });

  it("matches the exhaustive result, including the 50 stored match cap, on seeded random input", async () => {
    const random = seededRandom(20260101);
    const amounts = ["10", "20", "30"];
    const currencies = ["USD", "EUR"];
    const references = ["r1", "r2", ""];
    const makeRows = (step: string, count: number): Row[] =>
      Array.from({ length: count }, (_, k) => ({
        step,
        id: `${step}${k}`,
        amount: amounts[Math.floor(random() * amounts.length)]!,
        currency: currencies[Math.floor(random() * currencies.length)]!,
        date: `2026-01-${String(1 + Math.floor(random() * 20)).padStart(2, "0")}`,
        reference: references[Math.floor(random() * references.length)]!,
      }));
    const firstRows = makeRows("a", 40);
    const secondRows = makeRows("b", 40);
    const expected = exhaustiveLink([...firstRows, ...secondRows]);
    expect(expected.matched).toHaveLength(MAX_MATCHES);

    const result = await linkFixtures(firstRows.map(stripStep), secondRows.map(stripStep));
    expect(pairsOf(result.matched)).toEqual(pairsOf(expected.matched));
    expect(result.unmatched_count).toBe(expected.unmatched_count);
  });

  it("finishes a large input within a bound and stores at most 50 matches", async () => {
    const size = 20_000;
    const first = Array.from({ length: size }, (_, i) => tx(`a${i}`, String(i + 1), "2026-01-01", `ra${i}`));
    const second = Array.from({ length: size }, (_, i) => tx(`b${i}`, String(i + 1), "2026-01-01", `rb${i}`));
    const started = performance.now();
    const result = await linkFixtures(first, second);
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(1_000);
    expect(result.matched).toHaveLength(MAX_MATCHES);
    expect(result.unmatched_count).toBe(0);
  });
});

function pairsOf(matched: Matched[]): [string, string, string][] {
  return matched.map((m) => [m.matched_by, m.left.id, m.right.id]);
}

function stripStep(row: Row): Tx {
  return { id: row.id, amount: row.amount, currency: row.currency, date: row.date, reference: row.reference };
}
