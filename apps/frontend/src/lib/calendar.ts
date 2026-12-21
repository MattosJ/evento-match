import { pad2 } from './format';

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "YYYY-MM-DD" de hoje, no fuso local. */
export function todayStr(): string {
  return toDateStr(new Date());
}

export function toDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateStr(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(dateStr: string, days: number): string {
  const date = parseDateStr(dateStr);
  date.setDate(date.getDate() + days);
  return toDateStr(date);
}

/** Datas "YYYY-MM-DD" entre start e end (inclusive), limitadas a 400 dias. */
export function datesBetween(startStr: string, endStr: string): string[] {
  const dates: string[] = [];
  let current = startStr;
  while (current <= endStr && dates.length < 400) {
    dates.push(current);
    current = addDays(current, 1);
  }
  return dates;
}

export function weekdayShort(dateStr: string): string {
  return WEEKDAY_SHORT[parseDateStr(dateStr).getDay()];
}

export function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month]} de ${year}`;
}

/** Semanas do mês; posições vazias (início/fim) ficam como null. */
export function monthMatrix(year: number, month: number): Array<Array<string | null>> {
  const startWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Array<string | null> = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(toDateStr(new Date(year, month, day)));
  }
  while (cells.length % 7 !== 0) cells.push(null);

  return chunk(cells, 7);
}

export function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
  return pages;
}
