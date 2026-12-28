import { describe, expect, it } from 'vitest';
import { createEventItemSchema, itemDecisionSchema } from './items.schemas';

describe('schemas de itens rejeitam campos desconhecidos (F-10)', () => {
  it('aceita payloads válidos', () => {
    expect(
      createEventItemSchema.parse({ name: 'Gelo', quantity: '2 sacos' }),
    ).toMatchObject({ name: 'Gelo', quantity: '2 sacos' });
    expect(itemDecisionSchema.parse({ decision: 'APPROVED' })).toEqual({
      decision: 'APPROVED',
    });
  });

  it('rejeita campos extras em createEventItemSchema', () => {
    expect(() =>
      createEventItemSchema.parse({ name: 'Gelo', campoExtra: true }),
    ).toThrow();
  });

  it('rejeita campos extras em itemDecisionSchema', () => {
    expect(() =>
      itemDecisionSchema.parse({ decision: 'APPROVED', campoExtra: true }),
    ).toThrow();
  });

  it('aceita quantidade combinando unidades e respeita o limite de 80 caracteres', () => {
    expect(
      createEventItemSchema.parse({ name: 'Carvão', quantity: '2 kg + 500 g' }),
    ).toMatchObject({ quantity: '2 kg + 500 g' });
    expect(() =>
      createEventItemSchema.parse({ name: 'Carvão', quantity: 'x'.repeat(81) }),
    ).toThrow();
  });
});
