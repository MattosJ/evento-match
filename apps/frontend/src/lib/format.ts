/** "2026-12-25" → "25/12/2026" */
export function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-');
  if (!year || !month || !day) return dateStr;
  return `${day}/${month}/${year}`;
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** "2026-12-25" ou "2026-12-25T19:00" → "25/12/2026" ou "25/12/2026 às 19:00" */
export function formatConfirmedSlot(slot: string): string {
  const [datePart, hourPart] = slot.split('T');
  const date = formatDate(datePart);
  return hourPart !== undefined ? `${date} às ${hourPart}` : date;
}
