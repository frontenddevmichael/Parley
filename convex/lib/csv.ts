export type LeadCsvRow = {
  name?: string;
  phone?: string;
  email?: string;
  note?: string;
  botName: string;
  firstMessage: string;
  createdAt: number;
  syncedToSheetAt?: number;
};

function cell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function iso(timestamp: number | undefined): string {
  return timestamp ? new Date(timestamp).toISOString() : "";
}

/** Build a UTF-8 CSV for leads with a header row and escaped cells. */
export function buildLeadsCsv(rows: LeadCsvRow[]): string {
  const header = ["Name", "Phone", "Email", "Note", "Bot", "First message", "Created", "Synced to Google Sheets"];
  const lines = [header.map(cell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        cell(row.name ?? ""),
        cell(row.phone ?? ""),
        cell(row.email ?? ""),
        cell(row.note ?? ""),
        cell(row.botName),
        cell(row.firstMessage),
        cell(iso(row.createdAt)),
        cell(iso(row.syncedToSheetAt)),
      ].join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}
