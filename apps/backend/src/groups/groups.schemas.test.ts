import { describe, expect, it } from 'vitest';
import {
  confirmSlotSchema,
  createGroupSchema,
  createInviteSchema,
  joinGroupSchema,
  replaceAvailabilitySchema,
  updateGroupSchema,
} from './groups.schemas';

describe('validação de datas e horários (F-07)', () => {
  it('rejeita datas que não existem no calendário', () => {
    expect(() =>
      createGroupSchema.parse({
        title: 'Evento',
        startDate: '2026-02-31',
        endDate: '2026-03-05',
      }),
    ).toThrow();
    expect(() =>
      replaceAvailabilitySchema.parse({
        slots: [{ dateStr: '2026-02-29', hourSlot: '19:00' }],
      }),
    ).toThrow();
    expect(() =>
      confirmSlotSchema.parse({ dateStr: '2026-13-01', hourSlot: null }),
    ).toThrow();
  });

  it('aceita datas reais, inclusive ano bissexto', () => {
    expect(
      createGroupSchema.parse({
        title: 'Evento',
        startDate: '2024-02-29',
        endDate: '2024-03-01',
      }),
    ).toMatchObject({ startDate: '2024-02-29', endDate: '2024-03-01' });
    expect(
      replaceAvailabilitySchema.parse({
        slots: [{ dateStr: '2027-12-31', hourSlot: '19:00' }],
      }).slots,
    ).toHaveLength(1);
  });

  it('rejeita anos fora do intervalo permitido', () => {
    expect(() =>
      createGroupSchema.parse({ title: 'Evento', startDate: '0000-01-01' }),
    ).toThrow();
    expect(() =>
      confirmSlotSchema.parse({ dateStr: '9999-12-31', hourSlot: null }),
    ).toThrow();
    expect(() =>
      replaceAvailabilitySchema.parse({ slots: [{ dateStr: '1899-12-31' }] }),
    ).toThrow();
    expect(() =>
      replaceAvailabilitySchema.parse({ slots: [{ dateStr: '2101-01-01' }] }),
    ).toThrow();
  });

  it('limita o intervalo startDate/endDate a 400 dias inclusivos', () => {
    expect(
      createGroupSchema.parse({
        title: 'Evento',
        startDate: '2026-01-01',
        endDate: '2027-02-04',
      }),
    ).toMatchObject({ startDate: '2026-01-01', endDate: '2027-02-04' });

    expect(() =>
      createGroupSchema.parse({
        title: 'Evento',
        startDate: '2026-01-01',
        endDate: '2027-02-05',
      }),
    ).toThrow();
  });

  it('aceita apenas horários cheios HH:00', () => {
    expect(
      replaceAvailabilitySchema.parse({
        slots: [{ dateStr: '2026-12-25', hourSlot: '19:00' }],
      }).slots,
    ).toHaveLength(1);
    expect(() =>
      replaceAvailabilitySchema.parse({
        slots: [{ dateStr: '2026-12-25', hourSlot: '19:59' }],
      }),
    ).toThrow();
    expect(() =>
      confirmSlotSchema.parse({ dateStr: '2026-12-25', hourSlot: '23:30' }),
    ).toThrow();
  });
});

describe('schemas de body rejeitam campos desconhecidos (F-10)', () => {
  it('rejeita campos extras em createGroupSchema e updateGroupSchema', () => {
    expect(() =>
      createGroupSchema.parse({ title: 'Evento', campoExtra: true }),
    ).toThrow();
    expect(updateGroupSchema.parse({ title: 'Evento' })).toMatchObject({ title: 'Evento' });
    expect(() =>
      updateGroupSchema.parse({ title: 'Evento', campoExtra: true }),
    ).toThrow();
  });

  it('rejeita campos extras em joinGroupSchema e createInviteSchema', () => {
    expect(joinGroupSchema.parse({ code: 'ABC234' })).toEqual({ code: 'ABC234' });
    expect(() => joinGroupSchema.parse({ code: 'ABC234', extra: 1 })).toThrow();
    expect(() =>
      createInviteSchema.parse({ email: 'user@example.com', extra: 1 }),
    ).toThrow();
  });

  it('rejeita campos extras em disponibilidade e confirmação, inclusive nos slots', () => {
    expect(replaceAvailabilitySchema.parse({ slots: [] })).toEqual({ slots: [] });
    expect(() => replaceAvailabilitySchema.parse({ slots: [], extra: 1 })).toThrow();
    expect(() =>
      replaceAvailabilitySchema.parse({
        slots: [{ dateStr: '2026-12-25', hourSlot: null, extra: 1 }],
      }),
    ).toThrow();
    expect(() =>
      confirmSlotSchema.parse({ dateStr: '2026-12-25', hourSlot: null, extra: 1 }),
    ).toThrow();
  });
});
