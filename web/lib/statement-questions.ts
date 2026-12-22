export const questions: readonly { question: string; answer: string; href?: string }[] = [
  {
    question: "Does a matching balance prove every entry is correct?",
    answer: "No. It proves the statement’s arithmetic is consistent. Two errors can cancel out, and a value in the wrong column can still tie. Review unusual entries against the source.",
    href: "/docs/output-contract",
  },
  {
    question: "Do I need an account to try it?",
    answer: "No. Run a sample statement without signing in. The workspace needs an account.",
  },
  {
    question: "What happens when a file does not tie out?",
    answer: "Open Books returns a typed refusal such as BALANCE_MISMATCH and blocks export. Check the cited rows against the statement, correct any extraction issue, and rerun. If the source itself is unclear, resolve it before posting.",
    href: "/docs/refusals",
  },
  {
    question: "Where do my files go?",
    answer: "Hosted runs copy each upload into a temporary directory and delete it when the run ends. Workspace history stays in your browser. The CLI and Python package do not upload your file.",
    href: "/docs/data-handling",
  },
  {
    question: "Is Open Books open source?",
    answer: "The engine, the npm package and the RoleNet model files are Apache-2.0. The website, hosted service and server code are proprietary to Lumeo.",
  },
  {
    question: "Is there an MCP server?",
    answer: "Yes. Run openbooks-mcp with npx and add it to Claude Code, Codex or any MCP client.",
    href: "/docs/mcp-quickstart-agents",
  },
  {
    question: "Can Open Books be deployed for our team?",
    answer: "Yes. Book a call with Lumeo to discuss your files and review process, then plan a deployment on your own servers.",
    href: "/contact",
  },
];
