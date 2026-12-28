import { todayStr } from './calendar';
import type { GroupMode } from '../types';

export interface AvailabilityGroupRules {
  mode: GroupMode;
  startDate: string | null;
  endDate: string | null;
  slotStartHour: number;
  slotEndHour: number;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const HOUR_PATTERN = /^([01]\d|2[0-3]):00$/;

export function isValidDateStr(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Data selecionável para disponibilidade: real, não vencida (>= hoje local) e
 * dentro da janela [startDate, endDate] do grupo quando configurada.
 */
export function isDateSelectable(
  dateStr: string,
  group: Pick<AvailabilityGroupRules, 'startDate' | 'endDate'>,
  today: string = todayStr(),
): boolean {
  if (!isValidDateStr(dateStr)) return false;
  if (dateStr < today) return false;
  if (group.startDate !== null && dateStr < group.startDate) return false;
  if (group.endDate !== null && dateStr > group.endDate) return false;
  return true;
}

export function isHourSlotSelectable(
  hourSlot: string,
  group: Pick<AvailabilityGroupRules, 'slotStartHour' | 'slotEndHour'>,
): boolean {
  if (!HOUR_PATTERN.test(hourSlot)) return false;
  const hour = Number(hourSlot.slice(0, 2));
  return hour >= group.slotStartHour && hour < group.slotEndHour;
}

export function availabilityKey(dateStr: string, hourSlot: string | null): string {
  return hourSlot === null ? dateStr : `${dateStr}|${hourSlot}`;
}

/** Valida uma chave "YYYY-MM-DD" (DAY) ou "YYYY-MM-DD|HH:00" (DAY_TIME). */
export function isAvailabilityKeyValid(
  key: string,
  group: AvailabilityGroupRules,
  today: string = todayStr(),
): boolean {
  const separator = key.indexOf('|');
  const dateStr = separator === -1 ? key : key.slice(0, separator);
  const hourSlot = separator === -1 ? null : key.slice(separator + 1);

  if (!isDateSelectable(dateStr, group, today)) return false;
  if (group.mode === 'DAY_TIME') {
    return hourSlot !== null && isHourSlotSelectable(hourSlot, group);
  }
  return hourSlot === null;
}

/** True quando existe ao menos uma data futura/dentro da janela para marcar. */
export function hasSelectableDates(
  group: Pick<AvailabilityGroupRules, 'startDate' | 'endDate'>,
  today: string = todayStr(),
): boolean {
  if (group.endDate !== null && group.endDate < today) return false;
  if (group.startDate !== null && group.endDate !== null && group.startDate > group.endDate) {
    return false;
  }
  return true;
}
