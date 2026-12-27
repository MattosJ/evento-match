import { weekdayShort } from './calendar';
import { formatConfirmedSlot, formatDate } from './format';
import type { GroupMatchStatus, MyGroup } from '../types';

export const MATCH_STATUS_LABEL: Record<GroupMatchStatus, string> = {
  matched: 'Confirmado',
  partial: 'Parcial',
  pending: 'Aguardando',
};

export function matchStatusBadgeClass(status: GroupMatchStatus): string {
  if (status === 'matched') return 'badge badge-ok';
  if (status === 'partial') return 'badge badge-partial';
  return 'badge';
}

export function describeTopSlot(group: MyGroup): string {
  if (group.status === 'CONFIRMED' && group.confirmedSlot !== null) {
    return `Data confirmada: ${formatConfirmedSlot(group.confirmedSlot)}`;
  }
  if (group.topSlot === null) {
    return 'Nenhuma disponibilidade marcada ainda.';
  }
  const { dateStr, hourSlot, count, isMatch } = group.topSlot;
  const hour = hourSlot !== null ? ` às ${hourSlot}` : '';
  const when = `${weekdayShort(dateStr)}, ${formatDate(dateStr)}${hour}`;
  const kind = isMatch ? 'Melhor opção' : 'Melhor parcial';
  return `${kind}: ${when} · ${count}/${group.membersCount} podem`;
}
