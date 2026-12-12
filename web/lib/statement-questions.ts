export const questions: readonly { question: string; answer: string; href?: string }[] = [
  {
    question: "How can a CA firm check a bank statement before month-end close?",
    answer: "Open Books extracts transactions and compares the opening balance plus credits minus debits with the printed closing balance. If the figures disagree, it blocks the export. For a verified statement, reviewers can trace individual amounts to a source page or row.",
    href: "/docs/quickstart",
  },
  {
    question: "Does a matching balance prove every entry is correct?",
    answer: "No. Two errors can cancel each other out. A balance check tests the arithmetic within a statement. Your team still needs to compare the entries with the client ledger and review unusual transactions.",
    href: "/docs/output-contract",
  },
  {
    question: "Do I need an account to try it?",
    answer: "No. Choose a sample statement in the playground and run it without signing in or uploading a client file.",
  },
  {
    question: "What happens when a file does not tie out?",
    answer: "You get a typed refusal, such as BALANCE_MISMATCH, with the reason. No data is released.",
  },
  {
    question: "Which files can I use?",
    answer: "CSV, OFX, QFX, MT940, camt.053 XML, PDF, scans and Excel. Word files are not supported yet.",
  },
  {
    question: "Can I run it myself?",
    answer: "Yes. Use the npm package, the Python package or the self-hosted HTTP API.",
  },
  {
    question: "Is there an MCP server?",
    answer: "Yes. Run openbooks-mcp with npx and add it to Claude Code, Codex or any MCP client.",
  },
  {
    question: "Where do my files go?",
    answer: "The Python server processes each upload in a temporary directory and deletes that copy when the run ends. Hosting, workspace storage and proxy policies can differ.",
    href: "/docs/data-handling",
  },
  {
    question: "Can you deploy Open Books for our firm?",
    answer: "Yes. Lumeo engineers work with your team to understand your files and review process, then deploy Open Books in your VPC or on your own servers.",
  },
];
