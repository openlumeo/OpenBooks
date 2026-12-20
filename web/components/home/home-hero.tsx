import { Wordmark } from "@/components/paper/paper-sky";
import { Backwaters } from "@/components/paper/backwaters";
import { AgentSetupMenu } from "./agent-setup-menu";

export function HomeHero() {
  return (
    <section id="hero" className="paper-hero">
      <div className="paper-scene">
        <Backwaters />
        <h1 aria-label="Open Books"><Wordmark /></h1>
      </div>
      <div className="site-col paper-copy">
        <p>Financial data, traceable to the source.</p>
        <p>Open Books checks the arithmetic in bank statements, settlements and tax documents. Get JSON with a source for each figure, or see why the numbers don’t add up.</p>
        <div id="get-started" className="paper-links">
          <a href="#playground">Try a sample ↓</a>
          <a href="/app">Open workspace →</a>
          <AgentSetupMenu />
        </div>
      </div>
    </section>
  );
}
