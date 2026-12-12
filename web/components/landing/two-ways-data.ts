export const SDK_TABS: readonly { id: "node" | "mcp" | "python" | "http"; label: string; code: string }[] = [
  {
    id: "node",
    label: "Node.js",
    code: `import { EngineError, isReleased, runFiles } from "@lumeo_hq/openbooks/core";

try {
  const results = await runFiles(["january.csv", "february.csv"], {
    currency: "INR",
    dateOrder: "dmy",
    opening: "1000.00",
    runTimeoutMs: 120_000,
  });
  for (const result of results) {
    if (isReleased(result)) {
      console.log(result.file, result.document.data.transactions.length);
    } else {
      console.warn(result.file, result.code, result.message);
    }
  }
} catch (error) {
  if (!(error instanceof EngineError)) throw error;
  console.error(error.kind, error.message, error.hint);
  process.exitCode = 1;
}`,
  },
  {
    id: "mcp",
    label: "MCP",
    code: `claude mcp add openbooks -- npx -y -p @lumeo_hq/openbooks openbooks-mcp`,
  },
  {
    id: "python",
    label: "Python",
    code: `from decimal import Decimal
from pathlib import Path
from openbooks import EngineFault, Params, process

params = Params(
    currency="INR",
    opening=Decimal("1000.00"),
    date_order="dmy",
)

try:
    document = process(Path("statement.csv"), params, strict=True)
except EngineFault as error:
    raise RuntimeError("Open Books could not run") from error

if document["status"] == "refused":
    print(document["error"]["code"], document["error"]["message"])
else:
    for row in document["data"]["transactions"]:
        amount = Decimal(row["amount"]["amount"])
        print(row["date"], row["direction"], amount, row["amount"]["currency"])`,
  },
  {
    id: "http",
    label: "HTTP",
    code: `curl -N http://127.0.0.1:8765/v1/runs \\
  -F 'files=@statement.csv' \\
  -F 'params={"currency":"INR","opening":"1000.00","date_order":"dmy"}'`,
  },
];
