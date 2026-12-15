export const templates = [
  {
    label: "Statement",
    name: "statement.csv",
    header: "Date,Description,Debit,Credit,Balance",
    rows: ["01/01/2026,Opening balance,,,1000.00", "02/01/2026,Sample payment,100.00,,900.00", "03/01/2026,Sample deposit,,50.00,950.00"],
    fields: ["Debit", "Credit", "Balance"],
  },
  {
    label: "1099-B",
    name: "form-1099-b.csv",
    header: "description,date_acquired,date_sold,proceeds,cost_basis,gain_loss,currency",
    rows: ["Fund A,2024-02-15,2025-03-18,850.00,600.00,250.00,USD", "Fund B,2024-04-20,2025-08-22,400.00,450.00,-50.00,USD", "Total,,,1250.00,1050.00,200.00,USD"],
    fields: ["proceeds", "cost_basis", "gain_loss"],
  },
  {
    label: "10-K table",
    name: "10-k-excerpt.csv",
    header: "Fiscal year,Revenue,Cost of revenue,Gross profit",
    rows: ["2025,152000,92000,60000", "2024,134000,84000,50000", "2023,118000,73000,45000"],
    fields: ["Revenue", "Cost of revenue", "Gross profit"],
  },
] as const;

export function previewCsv(text: string) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const template = templates.find((item) => item.header === header);
  if (!template || !lines.length || lines.length > 500 || text.includes('"')) {
    throw new Error("Use a sample CSV header with up to 500 unquoted rows for the local preview.");
  }
  const columns = template.header.split(",");
  const rows = lines.map((line, i) => {
    const cells = line.split(",");
    if (cells.length !== columns.length) throw new Error("Check the column count on line " + (i + 2));
    return Object.fromEntries(columns.map((column, j) => [column, cells[j] ?? ""]));
  });
  return { template, columns, rows };
}

export type Preview = ReturnType<typeof previewCsv>;

export function exampleCsv(template: typeof templates[number]) {
  return [template.header, ...template.rows].join("\n");
}
