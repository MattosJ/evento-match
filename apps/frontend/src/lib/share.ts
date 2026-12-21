import type { Group } from '../types';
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

export function resultMessage(group: Group): string {
  const what = group.mode === 'DAY_TIME' ? 'O dia/horário' : 'O dia';
  const when = group.confirmedSlot !== null ? formatConfirmedSlot(group.confirmedSlot) : null;
  return [
    `✅ ${what} de "${group.title}" foi confirmado!`,
    when !== null ? `Quando: ${when}` : '',
    groupLink(group),
  ]
    .filter((line) => line.length > 0)
    .join('\n');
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
