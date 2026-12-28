import { describe, expect, it } from 'vitest';
import {
  ITEM_QUANTITY_UNITS,
  MAX_ITEM_QUANTITY_LENGTH,
  hasInvalidQuantityPart,
  normalizeQuantityAmount,
  serializeItemQuantity,
} from '../src/lib/itemQuantity';

describe('quantidade com unidade', () => {
  it('expõe as unidades suportadas', () => {
    expect(ITEM_QUANTITY_UNITS).toEqual(['un', 'kg', 'g', 'L', 'ml', 'cx', 'pct']);
  });

  it('normaliza quantidades positivas em formato legível', () => {
    expect(normalizeQuantityAmount('2')).toBe('2');
    expect(normalizeQuantityAmount(' 2,5 ')).toBe('2,5');
    expect(normalizeQuantityAmount('02.50')).toBe('2,5');
    expect(normalizeQuantityAmount('')).toBeNull();
    expect(normalizeQuantityAmount('0')).toBeNull();
    expect(normalizeQuantityAmount('-3')).toBeNull();
    expect(normalizeQuantityAmount('abc')).toBeNull();
  });

  it('serializa múltiplas unidades ignorando linhas vazias', () => {
    expect(
      serializeItemQuantity([
        { amount: '2', unit: 'kg' },
        { amount: '', unit: 'un' },
        { amount: '500', unit: 'g' },
      ]),
    ).toBe('2 kg + 500 g');
    expect(serializeItemQuantity([{ amount: '', unit: 'un' }])).toBeNull();
  });

  it('sinaliza linhas preenchidas com valor inválido', () => {
    expect(hasInvalidQuantityPart([{ amount: '0', unit: 'kg' }])).toBe(true);
    expect(hasInvalidQuantityPart([{ amount: '3', unit: 'un' }])).toBe(false);
    expect(hasInvalidQuantityPart([{ amount: '', unit: 'un' }])).toBe(false);
    expect(serializeItemQuantity([{ amount: '0', unit: 'kg' }])).toBeNull();
  });

  it('respeita o limite de 80 caracteres do campo quantity', () => {
    const serialized = serializeItemQuantity([
      { amount: '1'.repeat(40), unit: 'kg' },
      { amount: '1'.repeat(40), unit: 'g' },
    ]);
    expect(serialized).toBe(`${'1'.repeat(40)} kg`);
    expect(serialized!.length).toBeLessThanOrEqual(MAX_ITEM_QUANTITY_LENGTH);
  });
});
