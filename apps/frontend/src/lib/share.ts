import type { EventItem, Group } from '../types';
import { formatConfirmedSlot } from './format';

export function groupLink(group: Pick<Group, 'code'>): string {
  return `${window.location.origin}/g/${group.code}`;
}

export function inviteMessage(group: Group): string {
  const what = group.mode === 'DAY_TIME' ? 'os dias e horários' : 'os dias';
  return [
    `Você está convidado para "${group.title}"! 🗓️`,
    `Marque ${what} em que pode:`,
    groupLink(group),
    `Código do grupo: ${group.code}`,
  ].join('\n');
}

export function resultMessage(group: Group, items: EventItem[] = []): string {
  const what = group.mode === 'DAY_TIME' ? 'O dia/horário' : 'O dia';
  const when = group.confirmedSlot !== null ? formatConfirmedSlot(group.confirmedSlot) : null;
  const approvedItems = items.filter((item) => item.effectiveStatus === 'APPROVED');
  const lines = [
    `✅ ${what} de "${group.title}" foi confirmado!`,
    `Código do grupo: ${group.code}`,
    when !== null ? `Quando: ${when}` : '',
  ];

  if (approvedItems.length > 0) {
    lines.push('Itens para levar:');
    for (const item of approvedItems) {
      const quantity =
        item.quantity !== null && item.quantity.trim().length > 0
          ? ` — ${item.quantity.trim()}`
          : '';
      const responsible =
        item.assignedTo !== null ? `Responsável: ${item.assignedTo.name}` : 'sem responsável';
      lines.push(`• ${item.name}${quantity} — ${responsible}`);
    }
  }

  lines.push(groupLink(group));
  return lines.filter((line) => line.length > 0).join('\n');
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
