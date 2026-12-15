// CSV serializer for harvest records. Used by the page and by test/record.test.ts.

const FORMULA_START = /^[=+\-@\t\r]/

// RFC 4180 field: always quoted, quotes doubled. Values that a spreadsheet would run as a
// formula get a leading apostrophe (CSV injection). Plain numbers are left as numbers.
export function csvField(value: unknown): string {
  if (value == null) return '""'
  if (typeof value === "number")
    return Number.isFinite(value) ? String(value) : '""'
  let s = String(value)
  if (FORMULA_START.test(s)) s = "'" + s
  return '"' + s.replace(/"/g, '""') + '"'
}

export function toCsv(
  records: Record<string, unknown>[],
  {
    wallet,
    generatedAt,
    notes = [],
  }: { wallet: string; generatedAt: string; notes?: string[] }
): string {
  const header = [
    "# Estimate, not tax advice. Check your jurisdiction.",
    "# Data by Coingecko API",
    ...(records[0] &&
    Object.keys(records[0]).some((c) => c.endsWith("_in_currency"))
      ? [
          "# *_in_currency columns: USD converted at CoinGecko's BTC-implied exchange rate nearest each swap",
        ]
      : []),
    ...notes.map((n) => `# ${n}`),
    `# Wallet: ${wallet}`,
    `# Generated: ${generatedAt}`,
  ]
  if (!records.length) return header.join("\r\n") + "\r\n"
  const cols = Object.keys(records[0])
  const rows = [
    cols.map(csvField).join(","),
    ...records.map((r) => cols.map((c) => csvField(r[c])).join(",")),
  ]
  return [...header, ...rows].join("\r\n") + "\r\n"
}

// Browser only: saves a CSV file.
export function saveCsv(filename: string, csv: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}
