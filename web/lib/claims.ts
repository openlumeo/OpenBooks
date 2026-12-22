export { sceneClaims } from "@/components/home/scenes/claims";

// Source register and evidence paths in docs/site-redesign/reports/PRD - Open Books.md.
export const features = [
  "Check statement arithmetic against figures printed in the file",
  "Return verified data and source evidence in openbooks.v1 JSON",
  "Refuse unproven files with one of seven codes",
];

export const outcomes = [
  {
    title: "Released", badge: "status: ok",
    description: "The data, the evidence behind it and every check that passed.",
    metrics: [["≥1", "Independent check"], ["5", "Stages passed"]],
    rows: [
      { key: "data", value: "accounts, batches, transactions" },
      { key: "evidence", value: "page, bbox, row, raw_text, method" },
      { key: "assertions", value: "expected, computed, passed" },
      { key: "file", value: "sha256, layout_version" },
    ],
    link: { href: "/docs/output-contract", label: "Read the contract" },
  },
  {
    title: "Refused", badge: "status: refused",
    description: "No partial data. A code and a message tell you what to fix.",
    metrics: [["7", "Refusal codes"], ["null", "Data returned"]],
    rows: [
      { key: "error.code", value: "One of seven codes" },
      { key: "error.message", value: "The reason in plain words" },
      { key: "error.file_sha256", value: "Hash of the input" },
      { key: "next step", value: "For example, declare the date order" },
    ],
    link: { href: "/docs/refusals", label: "Resolve a refusal" },
  },
];

export const suites = [
  ["Model and scans", 70, "26 of 26 expected releases", 0],
  ["Without the model", 64, "24 released, all decisions correct", 0],
  ["Independent holdout", 6, "3 originals released, 3 altered copies refused", 0],
  ["AgamiAI digital PDFs", 40, "All refused. Printed balances do not reconcile.", 0],
  ["AgamiAI scans", 16, "0 of 16 released. No rows extracted.", 0],
  ["Headerless PDFs", 60, "52 correct releases, 6 abstentions, 2 other refusals", 0],
] as const;

export const evidenceViews = [
  { label: "Overview", rows: suites, note: "AgamiAI provides third-party synthetic data under Apache-2.0. A wrong release contains figures that differ from the source." },
  { label: "Digital PDFs", rows: [suites[2], suites[3]], note: "All 54 transactions in the independent originals matched on every scored field. All 6,404 AgamiAI rows matched, yet each file returned BALANCE_MISMATCH." },
  { label: "Scans", rows: [suites[4]], note: "These scans yielded no rows. Review the source or request a digital export." },
  { label: "Headerless PDFs", rows: [suites[5]], note: "The model proposes column roles. The arithmetic still has to prove the result." },
  { label: "Speed", rows: [["Text-layer PDF", 12, "23.44 ms", "25.40 ms"], ["Scan", 8, "427.73 ms", "461.62 ms"]], note: "Synthetic fixtures on main-release-20261208, 9 December 2026. Timing varies by input and hardware." },
] as const;

export const deployments = [
  {
    title: "Hosted workspace", description: "Upload a statement, review checks and evidence, then download JSON.",
    rows: [
      { key: "Runs on", value: "Lumeo’s hosted service" },
      { key: "Files", value: "Temporary copy deleted after each run. History stays in your browser." },
      { key: "Account", value: "Try samples anonymously. Sign in for your own files." },
    ],
    link: { href: "/app", label: "Open workspace" },
  },
  {
    title: "Your machine", description: "npm CLI and MCP server for terminals and agents.",
    registry: "openbooks",
    rows: [
      { key: "Runs on", value: "Node 20+ and Python 3.11+" },
      { key: "Files", value: "Read locally on your computer" },
      { key: "Licence", value: "Apache-2.0" },
    ],
    link: { href: "/docs/npm-cli-quickstart", label: "Install the CLI" },
  },
  {
    title: "Your code", description: "Install the Python package with pip install openbooks.",
    registry: "pypi",
    rows: [
      { key: "Runs on", value: "Python 3.11+" },
      { key: "Files", value: "Processed in your Python process" },
      { key: "Licence", value: "Apache-2.0" },
    ],
    link: { href: "/docs/python", label: "Use Python" },
  },
  {
    title: "Your infrastructure", description: "Run the engine and workspace in Docker on your servers by arrangement.",
    rows: [
      { key: "Runs on", value: "Your VPC or servers" },
      { key: "Files", value: "Stay inside your network" },
      { key: "Licence", value: "Proprietary server code from Lumeo" },
    ],
    link: { href: "/contact", label: "Discuss deployment" },
  },
] as const;
