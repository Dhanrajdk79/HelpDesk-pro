/** Builds RFC 4180 CSV text. Cells starting with = + - @ are prefixed to stop spreadsheet formula injection. */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escape = (value: string | number | null | undefined): string => {
    if (value === null || value === undefined) return '';
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
    return text;
  };
  return [headers, ...rows].map((row) => row.map(escape).join(',')).join('\r\n') + '\r\n';
}
