import { describe, expect, it } from 'vitest';
import {
  hasSelectableDates,
  isAvailabilityKeyValid,
  isDateSelectable,
  isHourSlotSelectable,
} from '../src/lib/availability';
import type { AvailabilityGroupRules } from '../src/lib/availability';

const baseRules: AvailabilityGroupRules = {
  mode: 'DAY',
  startDate: '2099-06-10',
  endDate: '2099-06-20',
  slotStartHour: 8,
  slotEndHour: 22,
};

describe('regras de disponibilidade', () => {
  it('bloqueia datas vencidas, anteriores ao início ou posteriores ao fim', () => {
    expect(isDateSelectable('2099-06-09', baseRules, '2099-06-01')).toBe(false);
    expect(isDateSelectable('2099-06-10', baseRules, '2099-06-01')).toBe(true);
    expect(isDateSelectable('2099-06-20', baseRules, '2099-06-01')).toBe(true);
    expect(isDateSelectable('2099-06-21', baseRules, '2099-06-01')).toBe(false);
    expect(isDateSelectable('2099-06-15', baseRules, '2099-06-16')).toBe(false);
    expect(isDateSelectable('2026-02-31', baseRules, '2026-01-01')).toBe(false);
  });

  it('bloqueia horários fora da grade do grupo', () => {
    expect(isHourSlotSelectable('08:00', baseRules)).toBe(true);
    expect(isHourSlotSelectable('21:00', baseRules)).toBe(true);
    expect(isHourSlotSelectable('22:00', baseRules)).toBe(false);
    expect(isHourSlotSelectable('07:00', baseRules)).toBe(false);
    expect(isHourSlotSelectable('19:30', baseRules)).toBe(false);
  });

  it('valida chaves completas conforme o modo do grupo', () => {
    expect(isAvailabilityKeyValid('2099-06-15', baseRules, '2099-06-01')).toBe(true);
    expect(isAvailabilityKeyValid('2099-06-15|19:00', baseRules, '2099-06-01')).toBe(false);
    const dayTimeRules: AvailabilityGroupRules = { ...baseRules, mode: 'DAY_TIME' };
    expect(isAvailabilityKeyValid('2099-06-15|19:00', dayTimeRules, '2099-06-01')).toBe(true);
    expect(isAvailabilityKeyValid('2099-06-15|22:00', dayTimeRules, '2099-06-01')).toBe(false);
    expect(isAvailabilityKeyValid('2099-06-15', dayTimeRules, '2099-06-01')).toBe(false);
  });

  it('indica quando não há datas futuras na janela', () => {
    expect(hasSelectableDates(baseRules, '2099-06-01')).toBe(true);
    expect(hasSelectableDates(baseRules, '2099-06-20')).toBe(true);
    expect(hasSelectableDates(baseRules, '2099-06-21')).toBe(false);
  });
});
