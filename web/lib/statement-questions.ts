export const questions: readonly { question: string; answer: string; href?: string }[] = [
  {
    question: "How can a team review a bank statement before close?",
    answer: "Run the statement through Open Books to extract transactions, compare the statement arithmetic and trace values to their source page or row. If the figures disagree, export is blocked. Review the cited rows, investigate the difference, then rerun before posting.",
    href: "/docs/quickstart",
  },
  {
    question: "Does a matching balance prove every entry is correct?",
    answer: "No. Errors can cancel each other out, and a value in the wrong column may not be caught by arithmetic checks. Compare entries with the relevant ledger and review unusual transactions against their source.",
    href: "/docs/output-contract",
  },
  {
    question: "Do I need an account to try it?",
    answer: "No. Choose a sample statement in the playground and run it without signing in or uploading a client file.",
  },
  {
    question: "What happens when a file does not tie out?",
    answer: "Open Books returns a typed refusal such as BALANCE_MISMATCH and blocks export. Check the cited rows against the statement, correct any extraction issue, and rerun. If the source itself is unclear, resolve it before posting.",
  },
  {
    question: "Which files can I use?",
    answer: "Supported inputs include CSV, OFX, QFX, STA, MT940, TXT, CAMT.053 XML, PDF (including scans via OCR), PNG, JPG and XLSX. Size limits depend on input type and hosting setup; check the supported formats and limits guide before processing a large file. Word files are not supported.",
    href: "/docs/supported-formats-and-limits",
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
    question: "Can Open Books be deployed for our team?",
    answer: "Yes. Book a deployment call with Lumeo to discuss your files and review process, then plan a deployment in your VPC or on-premises with your team.",
  },
];
