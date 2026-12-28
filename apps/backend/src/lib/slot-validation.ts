export type SlotMode = 'DAY' | 'DAY_TIME';

export const MIN_DATE_STR = '1900-01-01';
export const MAX_DATE_STR = '2100-12-31';
export const DATE_STR_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const HOUR_SLOT_PATTERN = /^([01]\d|2[0-3]):00$/;

export interface MatchSlotRules {
  startDate?: string | null;
  endDate?: string | null;
  slotStartHour?: number;
  slotEndHour?: number;
  /** Data de referência YYYY-MM-DD para descartar slots vencidos (default: hoje UTC). */
  today?: string;
}

export interface SlotRules extends MatchSlotRules {
  mode: SlotMode;
}

/** Data "YYYY-MM-DD" real no calendário (rejeita 2026-02-31, mês 13 etc.). */
export function isValidCalendarDate(value: string): boolean {
  const [yearRaw, monthRaw, dayRaw] = value.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const day = Number(dayRaw);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Formato, calendário real e faixa suportada de datas. */
export function isValidDateStr(value: string): boolean {
  return (
    DATE_STR_PATTERN.test(value) &&
    isValidCalendarDate(value) &&
    value >= MIN_DATE_STR &&
    value <= MAX_DATE_STR
  );
}

/** "YYYY-MM-DD" de hoje em UTC (mesma referência das datas persistidas). */
export function todayUtcDateStr(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Retorna a mensagem de violação do slot contra as regras do grupo, ou null
 * quando o slot é válido. Cobre formato real, modo, janela de datas, datas
 * vencidas e grade de horários.
 */
export function validateSlotRules(
  rules: SlotRules,
  dateStr: string,
  hourSlot: string | null,
): string | null {
  if (!isValidDateStr(dateStr)) {
    return `Data ${dateStr} inválida`;
  }

  if (rules.mode === 'DAY_TIME') {
    if (hourSlot === null) return 'hourSlot é obrigatório no modo DAY_TIME';
    if (!HOUR_SLOT_PATTERN.test(hourSlot)) return `Horário ${hourSlot} inválido`;
  } else if (hourSlot !== null) {
    return 'hourSlot não deve ser informado no modo DAY';
  }

  const today = rules.today ?? todayUtcDateStr();
  if (dateStr < today) {
    return `Data ${dateStr} já passou`;
  }
  if (rules.startDate !== null && rules.startDate !== undefined && dateStr < rules.startDate) {
    return `Data ${dateStr} é anterior ao início do grupo`;
  }
  if (rules.endDate !== null && rules.endDate !== undefined && dateStr > rules.endDate) {
    return `Data ${dateStr} é posterior ao fim do grupo`;
  }
  if (hourSlot !== null && rules.slotStartHour !== undefined && rules.slotEndHour !== undefined) {
    const hour = Number(hourSlot.slice(0, 2));
    if (hour < rules.slotStartHour || hour >= rules.slotEndHour) {
      return `Horário ${hourSlot} fora do intervalo permitido (${rules.slotStartHour}:00–${rules.slotEndHour}:00)`;
    }
  }
  return null;
}

export function isSlotValidForRules(
  rules: SlotRules,
  dateStr: string,
  hourSlot: string | null,
): boolean {
  return validateSlotRules(rules, dateStr, hourSlot) === null;
}
