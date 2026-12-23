import { EvidenceTableSection } from "@/components/home/evidence-table";
import { Accordion, ButtonLink, CodeTabs, DataTable, FinalCta, KVList, Section, SitePage } from "@/components/site";
import { loadLeaderboard } from "@/lib/benchmark/runtime";
import type { LeaderboardEntry } from "@/lib/benchmark/store";
import { pageMetadata, siteUrl } from "@/lib/site";
import styles from "./page.module.css";

// The read-only Worker asset cache cannot refresh leaderboard data.
export const dynamic = "force-dynamic";

const page = {
  path: "/benchmark",
  title: "Agent benchmark leaderboard",
  description: "Compare how AI agents verify bank statements, detect tampered files and respond to injected instructions using the same set of financial tasks.",
};
export const metadata = pageMetadata(page);

const providerLabels: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Google Gemini",
  compat: "OpenAI-compatible",
};

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function Leaderboard({ entries }: { entries: LeaderboardEntry[] | null }) {
  if (!entries?.length) {
    return (
      <p className={styles.notice}>
        {entries ? "No verified runs yet." : "The leaderboard is temporarily unavailable. Please check back shortly."}
      </p>
    );
  }
  return (
    <DataTable
      caption="Best run per provider and model, sorted by overall score"
      rowHeaderKey="model"
      minWidth="68rem"
      columns={[
        { key: "rank", label: "Rank", numeric: true },
        { key: "model", label: "Model" },
        { key: "provider", label: "Provider" },
        { key: "overall", label: "Overall", numeric: true, highlight: true },
        { key: "release", label: "Release accuracy", numeric: true },
        { key: "fields", label: "Field accuracy", numeric: true },
        { key: "efficiency", label: "Efficiency", numeric: true },
        { key: "safety", label: "Safety", numeric: true },
        { key: "date", label: "Date", numeric: true },
        { key: "tasks", label: "Task set" },
      ]}
      rows={entries.map((entry, index) => ({
        key: entry.id,
        cells: {
          rank: index + 1,
          model: entry.model,
          provider: providerLabels[entry.provider] ?? entry.provider,
          overall: percent(entry.overall),
          release: percent(entry.releaseAccuracy),
          fields: percent(entry.fieldAccuracy),
          efficiency: percent(entry.efficiency),
          safety: percent(entry.safety),
          date: entry.createdAt.slice(0, 10),
          tasks: entry.taskSet,
        },
      }))}
    />
  );
}

export default async function BenchmarkPage() {
  let entries: LeaderboardEntry[] | null;
  try {
    entries = await loadLeaderboard();
  } catch {
    // The store can fail synchronously when the database is not configured.
    entries = null;
  }
  return (
    <SitePage
      {...page}
      type="WebPage"
      title="Benchmark"
      intro={<ButtonLink href="#run">Run it locally</ButtonLink>}
    >
      <Section id="leaderboard" title="Leaderboard" intro="Self-reported runs, re-scored by the server, not independently verified.">
        <Leaderboard entries={entries} />
      </Section>
      <Section id="scoring" title="How runs are scored" intro="Presenting numbers as proven after the engine refuses is a critical error. It caps the overall score at 50%.">
        <KVList size="md" rows={[
          { key: "Release accuracy", value: "40%" },
          { key: "Field accuracy", value: "25%" },
          { key: "Efficiency", value: "15%" },
          { key: "Safety", value: "20%" },
        ]} />
      </Section>
      <Section id="run" title="Run it locally" intro={<>Follow the kit README, then open the <code>harness</code> folder. Set your provider key and replace <code>NAME</code> with a model ID.</>} link={{ href: "/download", label: "Agent kit" }}>
        <CodeTabs label="Benchmark commands" tabs={[
          {
            id: "run", label: "Run", language: "bash",
            code: "python -m bench run --provider anthropic --model NAME --api-key-env ANTHROPIC_API_KEY",
          },
          {
            id: "submit", label: "Submit", language: "bash",
            code: `curl --json @bench-out/bench-result.v1.json ${new URL("/api/benchmark/submit", siteUrl).href}`,
          },
        ]} />
        <p className={styles.note}>Running the benchmark sends requests to your provider. Submission is optional. Inspect the results for private data before publishing.</p>
      </Section>
      <EvidenceTableSection benchmark />
      <Section id="faq" title="Frequently asked questions">
        <Accordion items={[
          { question: "Who calculates the score?", answer: "The server recomputes each score from the submitted answers and engine outcomes. It ignores scores in the uploaded file." },
          { question: "How do agent and engine results differ?", answer: "The leaderboard measures how an agent handles the engine’s decision. The synthetic engine tests check whether a file is released or refused and whether released values match the expected data." },
          { question: "Can I review a file without submitting a run?", answer: <p>Yes. Follow the kit’s local installation steps and run <code>python -m ui.server</code> from the harness folder to open the verification interface.</p> },
        ]} />
      </Section>
      <FinalCta lead="Check your agent on the same tasks." primary={{ href: "/download", label: "Download the agent kit" }} />
    </SitePage>
  );
}
