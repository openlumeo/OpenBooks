import { Accordion, ButtonLink, CodeTabs, FinalCta, Section, SitePage, SpecCards } from "@/components/site";
import { AGENT_CHAT_PROMPT, CHECK_PROMPT, MCP_SERVERS_JSON, TRY_PROMPTS, STDIO_ARGS, STDIO_COMMAND } from "@/components/onboard/onboard-data";
import { pageMetadata } from "@/lib/site";
import styles from "./page.module.css";

const page = {
  path: "/get-started",
  title: "Connect your AI agent to Open Books",
  description: "Set up the Open Books MCP server, connect your AI client and verify a synthetic bank statement before working with your own financial files.",
};
export const metadata = pageMetadata(page);

const command = [STDIO_COMMAND, ...STDIO_ARGS].join(" ");

export default function GetStartedPage() {
  return (
    <SitePage
      {...page}
      type="WebPage"
      title="Get started"
      lead="Use Node.js 20 or newer. Start with a synthetic statement before granting access to client files."
      intro={<ButtonLink href="#setup">Set up your agent</ButtonLink>}
    >
      <Section id="setup" title="Set up your agent" intro="Paste the setup line into chat, run a client command in your terminal or copy the JSON into your config." link={{ href: "/docs/mcp", label: "MCP docs" }}>
        <CodeTabs className={styles.wrap} label="Agent setup" tabs={[
          { id: "chat", label: "Setup line", language: "text", code: AGENT_CHAT_PROMPT },
          { id: "claude", label: "Claude Code", language: "bash", code: "claude mcp add openbooks -- " + command },
          { id: "codex", label: "Codex", language: "bash", code: "codex mcp add openbooks -- " + command },
          { id: "stdio", label: "Any stdio client", language: "json", code: MCP_SERVERS_JSON },
        ]} />
      </Section>
      <Section id="access" title="Choose what your agent can read" intro="Your client may send tool responses to its model provider. Review its data settings first." link={{ href: "/docs/data-handling", label: "Data handling" }}>
        <SpecCards columns={1} cards={[
          { title: "Sample data only", description: <>Leave out <code>--root</code> and use the built-in sample. Inline uploads up to <code>1 MiB</code> remain available.</> },
          { title: "A folder you choose", description: <>Add <code>--root</code> and an absolute folder path. Request files by relative path.</> },
          { title: "Private HTTP", description: <>Set <code>OPENBOOKS_MCP_TOKEN</code> to at least <code>32</code> random ASCII characters. Keep the service on localhost.</> },
        ]} />
      </Section>
      <Section id="doctor" title="Check it works" intro="Restart your client and ask it to check whether the Python engine is available.">
        <CodeTabs className={styles.wrap} label="Doctor prompt" tabs={[{ id: "doctor", label: "Paste into chat", code: CHECK_PROMPT, language: "text" }]} />
      </Section>
      <Section id="prompts" title="Try it out" intro="Copy a prompt into your agent. For local files, grant folder access first.">
        <ul className={styles.prompts}>
          {TRY_PROMPTS.map(({ id, title, prompt }) => (
            <li key={id}>
              <CodeTabs className={styles.wrap} label={title} tabs={[{
                id, label: title, language: "text",
                code: id === "verify-sample"
                  ? "Use Open Books to verify the synthetic sample statement. Show the proof or explain the refusal."
                  : prompt,
              }]} />
            </li>
          ))}
        </ul>
      </Section>
      <Section id="faq" title="Frequently asked questions">
        <Accordion items={[
          { question: "What if the engine is missing?", answer: <p>Install Python 3.11 or newer. Run <code>npx -y @lumeo_hq/openbooks install-engine --scan</code> in your terminal, then repeat the doctor check.</p> },
          { question: "Why can’t my agent open a file?", answer: <p>Check that <code>--root</code> points to an existing folder. Restart the client, then use a path relative to that folder.</p> },
          { question: "Which configs are in the kit?", answer: "The kit includes configs for Claude Desktop, Cursor, VS Code Copilot, Goose, Gemini CLI and Cline, plus setup commands for Claude Code and Codex." },
        ]} />
      </Section>
      <FinalCta lead="Keep the setup and samples together." primary={{ href: "/download", label: "Download the agent kit" }} />
    </SitePage>
  );
}
