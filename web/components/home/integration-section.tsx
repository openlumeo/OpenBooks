import { CodeTabs, Section } from "@/components/site";
import { AgentSetupMenu } from "./agent-setup-menu";
import styles from "./details.module.css";

export function IntegrationSection() {
  return (
    <Section id="developers" title="Works from the stack you already use"
      intro="The same engine runs behind the CLI, Python, Node.js, the HTTP API and MCP. Same file in, same openbooks.v1 document out.">
      <div className={styles.actions}>
        <a href="/examples/statement.csv" download>Download synthetic statement.csv ↓</a>
        <AgentSetupMenu />
      </div>
      <CodeTabs label="Ways to run Open Books" storageKey="openbooks.integration" tabs={[
        { id: "cli", label: "CLI", language: "bash", code: `npm i -g @lumeo_hq/openbooks
openbooks statement.csv --currency INR` },
        { id: "python", label: "Python", language: "py", code: `from openbooks import Params, process

doc = process("statement.csv", Params(currency="INR"))
if doc["status"] == "ok":
    print(doc["data"]["transactions"])
else:
    print(doc["error"]["code"])` },
        { id: "node", label: "Node.js", language: "ts", code: `import { runFiles, isReleased } from "@lumeo_hq/openbooks/core";

const [result] = await runFiles(["statement.csv"], {
  currency: "INR", dateOrder: "dmy",
});
console.log(isReleased(result) ? result.document.data : result.code);` },
        { id: "http", label: "HTTP API (preview)", language: "bash", code: `curl -H "Authorization: Bearer $OPENBOOKS_API_KEY" \\
  -F 'files=@statement.csv' \\
  -F 'params={"currency":"INR","date_order":"dmy"}' \\
  "$OPENBOOKS_BASE_URL/api/v1/runs"` },
        { id: "mcp", label: "MCP", language: "bash", code: "claude mcp add openbooks -- npx -y -p @lumeo_hq/openbooks openbooks-mcp" },
      ]} />
      <p className={styles.note}>Setup commands for Claude Code and Codex. The <a href="/download">agent kit</a> adds configs for Claude Desktop, Cursor, VS Code Copilot, Goose, Gemini CLI and Cline.</p>
    </Section>
  );
}
