import { expect, it } from "vitest";
import { lifetimeTotal, packages, parseWeek } from "@/lib/npm-downloads";

const sample = {
  package: packages[0], start: "2026-12-01", end: "2026-12-07",
  downloads: Array.from({ length: 7 }, (_, i) => ({ day: "2026-12-0" + (i + 1), downloads: i })),
};

it("preserves the seven daily counts, including zero", () => {
  expect(parseWeek(packages[0], sample)?.daily).toEqual([0, 1, 2, 3, 4, 5, 6]);
});

it("rejects missing days, incorrect dates, invalid counts and other packages", () => {
  expect(parseWeek(packages[1], sample)).toBeNull();
  expect(parseWeek(packages[0], { ...sample, end: "2026-12-08" })).toBeNull();
  expect(parseWeek(packages[0], { ...sample, downloads: sample.downloads.slice(1) })).toBeNull();
  for (const first of [{ day: sample.start, downloads: -1 }, { day: sample.end, downloads: 7 }]) {
    expect(parseWeek(packages[0], { ...sample, downloads: [first, ...sample.downloads.slice(1)] })).toBeNull();
  }
});

it("counts every day exactly once across multiple years including leap day", async () => {
  const windows = [
    ["2026-11-18", "2027-11-17"],
    ["2027-11-18", "2028-11-16"],
    ["2028-11-17", "2028-11-20"],
  ];
  let i = 0;
  const total = await lifetimeTotal(packages[0], "2028-11-20", async (path) => {
    const [start, end] = windows[i++]!;
    expect(path).toBe("point/" + start + ":" + end + "/" + packages[0]);
    return { package: packages[0], start, end, downloads: i * 5 };
  });
  expect(total).toBe(30);
});

it("uses the MCP launch date and rejects truncated counts", async () => {
  const read = async (path: string) => {
    expect(path).toBe("point/2026-11-24:2026-12-07/@lumeo_hq/openbooks-mcp");
    return { package: packages[1], start: "2026-12-01", end: "2026-12-07", downloads: 42 };
  };
  await expect(lifetimeTotal(packages[1], sample.end, read)).rejects.toThrow("Incomplete npm history");
});
