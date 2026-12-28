import {
  HOUR_SLOT_PATTERN,
  isValidDateStr,
  validateSlotRules,
  type MatchSlotRules,
  type SlotRules,
} from '../lib/slot-validation';

export type MatchMode = 'DAY' | 'DAY_TIME';
export type MatchRule = 'ALL' | 'MAJORITY';

export interface MatchMember {
  id: string;
  name: string;
}

export interface MatchAvailability {
  userId: string;
  dateStr: string;
  hourSlot: string | null;
}

export interface MatchSlot {
  dateStr: string;
  hourSlot: string | null;
  count: number;
  matchedUserIds: string[];
  missingUsers: MatchMember[];
  isMatch: boolean;
}

export interface MatchResult {
  totalMembers: number;
  /** Slots ordenados por nº de membros (desc), depois data/horário (asc). */
  slots: MatchSlot[];
}

interface SlotAccumulator {
  dateStr: string;
  hourSlot: string | null;
  userIds: Set<string>;
}

/**
 * Agrupa as disponibilidades por slot — `dateStr` no modo DAY, `dateStr` +
 * `hourSlot` no modo DAY_TIME — e avalia cada slot contra a regra do grupo:
 * ALL exige todos os membros; MAJORITY exige estritamente mais de 50%.
 */
export function computeMatch(input: {
  mode: MatchMode;
  matchRule: MatchRule;
  members: MatchMember[];
  availabilities: MatchAvailability[];
  /**
   * Regras opcionais do grupo (janela de datas, grade de horários e data de
   * referência). Quando informadas, slots legados fora da janela ou vencidos
   * são ignorados no ranking em vez de distorcer o resultado.
   */
  rules?: MatchSlotRules;
}): MatchResult {
  const { mode, matchRule, members, availabilities, rules } = input;
  const totalMembers = members.length;

  const orderById = new Map(members.map((member, index) => [member.id, index] as const));
  const slots = new Map<string, SlotAccumulator>();

  for (const availability of availabilities) {
    // Defesa em profundidade: só considera disponibilidades de membros atuais.
    if (!orderById.has(availability.userId)) continue;
    if (!isSlotAllowed(mode, rules, availability)) continue;
    const key = slotKey(mode, availability);
    if (key === null) continue;

    let slot = slots.get(key);
    if (!slot) {
      slot = {
        dateStr: availability.dateStr,
        hourSlot: mode === 'DAY' ? null : availability.hourSlot,
        userIds: new Set(),
      };
      slots.set(key, slot);
    }
    slot.userIds.add(availability.userId);
  }

  const isMatch = (count: number): boolean =>
    matchRule === 'ALL' ? count === totalMembers : count * 2 > totalMembers;

  const result: MatchSlot[] = [...slots.values()].map((slot) => {
    const matchedUserIds = [...slot.userIds].sort(
      (a, b) => (orderById.get(a) ?? 0) - (orderById.get(b) ?? 0),
    );
    return {
      dateStr: slot.dateStr,
      hourSlot: slot.hourSlot,
      count: matchedUserIds.length,
      matchedUserIds,
      missingUsers: members.filter((member) => !slot.userIds.has(member.id)),
      isMatch: isMatch(matchedUserIds.length),
    };
  });

  result.sort(
    (a, b) =>
      b.count - a.count ||
      a.dateStr.localeCompare(b.dateStr) ||
      (a.hourSlot ?? '').localeCompare(b.hourSlot ?? ''),
  );

  return { totalMembers, slots: result };
}

function slotKey(mode: MatchMode, availability: MatchAvailability): string | null {
  if (mode === 'DAY') return availability.dateStr;
  return availability.hourSlot === null ? null : `${availability.dateStr}T${availability.hourSlot}`;
}

function isSlotAllowed(
  mode: MatchMode,
  rules: MatchSlotRules | undefined,
  availability: MatchAvailability,
): boolean {
  const { dateStr, hourSlot } = availability;
  // Sempre descarta dados legados malformados.
  if (!isValidDateStr(dateStr)) return false;
  if (mode === 'DAY') {
    if (hourSlot !== null) return false;
  } else if (hourSlot === null || !HOUR_SLOT_PATTERN.test(hourSlot)) {
    return false;
  }

  if (rules === undefined) return true;

  const fullRules: SlotRules = {
    mode,
    startDate: rules.startDate ?? null,
    endDate: rules.endDate ?? null,
    slotStartHour: rules.slotStartHour ?? 0,
    slotEndHour: rules.slotEndHour ?? 24,
    today: rules.today,
  };
  return validateSlotRules(fullRules, dateStr, hourSlot) === null;
}
