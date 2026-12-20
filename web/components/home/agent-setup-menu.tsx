"use client";

import { useRef, useState } from "react";
import { ChevronDown, Copy } from "lucide-react";
import { AGENT_CHAT_PROMPT, agentById } from "@/components/onboard/onboard-data";
import { SmartLink } from "@/components/site/smart-link";
import styles from "./intro.module.css";

const commands = [
  ["Copy setup line", AGENT_CHAT_PROMPT],
  ["Copy Claude Code command", agentById("claude-code").cards.find(card => card.id === "add")?.code],
  ["Copy Codex command", agentById("codex").cards.find(card => card.id === "add")?.code],
] as const;

export function AgentSetupMenu() {
  const summary = useRef<HTMLElement>(null);
  const [feedback, setFeedback] = useState("");
  async function copy(command: string) {
    try {
      await navigator.clipboard.writeText(command);
      setFeedback("Copied to clipboard");
    } catch {
      setFeedback(command);
    }
  }

  return (
    <details className={styles.setup}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onToggle={event => { if (!event.currentTarget.open) setFeedback(""); }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
          summary.current?.focus();
        }
      }}>
      <summary ref={summary}>Set up with your agent <ChevronDown size={15} aria-hidden /></summary>
      <div className={styles.menu}>
        {commands.map(([label, command]) => command && (
          <button type="button" key={label} onClick={() => copy(command)}>
            {label}<Copy size={14} aria-hidden />
          </button>
        ))}
        <SmartLink href="/docs/mcp">Connect MCP</SmartLink>
        <SmartLink href="/get-started">All agents and setup steps</SmartLink>
        <output>{feedback}</output>
      </div>
    </details>
  );
}
