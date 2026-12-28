export const ITEM_QUANTITY_UNITS = ['un', 'kg', 'g', 'L', 'ml', 'cx', 'pct'] as const;
export type ItemQuantityUnit = (typeof ITEM_QUANTITY_UNITS)[number];

/** Mesmo limite máximo aceito pelo schema Zod (`createEventItemSchema.quantity`). */
export const MAX_ITEM_QUANTITY_LENGTH = 80;
/** Máximo de pares quantidade+unidade exibidos no formulário. */
export const MAX_ITEM_QUANTITY_PARTS = 4;

export interface ItemQuantityPart {
  amount: string;
  unit: ItemQuantityUnit;
}

export function isItemQuantityUnit(value: string): value is ItemQuantityUnit {
  return (ITEM_QUANTITY_UNITS as readonly string[]).includes(value);
}

/**
 * Normaliza um valor numérico positivo para exibição legível em pt-BR
 * (aceita vírgula ou ponto decimal; retorna null para vazio/zero/inválido).
 */
export function normalizeQuantityAmount(raw: string): string | null {
  const normalized = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized) || !/[1-9]/.test(normalized)) return null;
  const [integerRaw = '0', fractionRaw = ''] = normalized.split('.');
  const integerPart = integerRaw.replace(/^0+(?=\d)/, '');
  const fractionPart = fractionRaw.replace(/0+$/, '');
  return fractionPart.length > 0 ? `${integerPart},${fractionPart}` : integerPart;
}

export function isQuantityPartEmpty(part: ItemQuantityPart): boolean {
  return part.amount.trim().length === 0;
}

/** True quando há alguma linha preenchida com valor ou unidade inválidos. */
export function hasInvalidQuantityPart(parts: readonly ItemQuantityPart[]): boolean {
  return parts.some(
    (part) =>
      !isQuantityPartEmpty(part) &&
      (normalizeQuantityAmount(part.amount) === null || !isItemQuantityUnit(part.unit)),
  );
}

/**
 * Serializa os pares quantidade+unidade como "2 kg + 500 g", ignorando linhas
 * vazias e respeitando o limite de 80 caracteres do campo `quantity` da API.
 */
export function serializeItemQuantity(parts: readonly ItemQuantityPart[]): string | null {
  let result = '';

  for (const part of parts) {
    if (isQuantityPartEmpty(part)) continue;
    const amount = normalizeQuantityAmount(part.amount);
    if (amount === null || !isItemQuantityUnit(part.unit)) return null;

    const chunk = `${amount} ${part.unit}`;
    const candidate = result.length === 0 ? chunk : `${result} + ${chunk}`;
    if (candidate.length > MAX_ITEM_QUANTITY_LENGTH) break;
    result = candidate;
  }

  return result.length > 0 ? result : null;
}
