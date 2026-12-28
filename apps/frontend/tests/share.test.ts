import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resultMessage, whatsappUrl } from '../src/lib/share';
import type { EventItem, Group } from '../src/types';

const group: Group = {
  id: 'group-1',
  code: 'ABC234',
  title: 'Churrasco de fim de ano',
  description: null,
  mode: 'DAY_TIME',
  matchRule: 'MAJORITY',
  startDate: null,
  endDate: null,
  slotStartHour: 8,
  slotEndHour: 22,
  status: 'CONFIRMED',
  creatorOnlyInvite: false,
  itemApprovalMode: 'CREATOR_OR_MAJORITY',
  confirmedSlot: '2099-12-25T19:00',
  owner: { id: 'owner-1', name: 'Owner', avatarUrl: null },
  createdAt: '2026-12-01T10:00:00.000Z',
};

function makeItem(overrides: Partial<EventItem>): EventItem {
  return {
    id: 'item-1',
    groupId: 'group-1',
    name: 'Carvão',
    quantity: '2 kg + 500 g',
    createdAt: '2026-12-01T10:00:00.000Z',
    createdById: 'owner-1',
    createdBy: { id: 'owner-1', name: 'Owner', avatarUrl: null },
    isCreatorPrelist: true,
    creatorStatus: 'APPROVED',
    assignedToId: null,
    assignedTo: null,
    effectiveStatus: 'APPROVED',
    validVotesCount: 0,
    requiredVotes: 1,
    hasUserVoted: false,
    ...overrides,
  };
}

describe('mensagem de resultado no WhatsApp', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { location: { origin: 'https://eventos.test' } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('inclui título, código, data/horário e itens com quantidade e responsável', () => {
    const items: EventItem[] = [
      makeItem({
        assignedToId: 'member-2',
        assignedTo: { id: 'member-2', name: 'Maria', avatarUrl: null },
      }),
      makeItem({
        id: 'item-2',
        name: 'Gelo',
        quantity: '3 cx',
        assignedToId: null,
        assignedTo: null,
      }),
      makeItem({
        id: 'item-3',
        name: 'Bolo',
        quantity: '1 un',
        effectiveStatus: 'PENDING',
      }),
    ];

    const message = resultMessage(group, items);

    expect(message).toContain('Churrasco de fim de ano');
    expect(message).toContain('Código do grupo: ABC234');
    expect(message).toContain('Quando: 25/12/2099 às 19:00');
    expect(message).toContain('Itens para levar:');
    expect(message).toContain('• Carvão — 2 kg + 500 g — Responsável: Maria');
    expect(message).toContain('• Gelo — 3 cx — sem responsável');
    expect(message).not.toContain('Bolo');
    expect(message).toContain('https://eventos.test/g/ABC234');

    const url = whatsappUrl(message);
    expect(url).toBe(`https://wa.me/?text=${encodeURIComponent(message)}`);
    expect(url).toContain(encodeURIComponent('Código do grupo: ABC234'));
  });

  it('mantém mensagem válida quando não há itens aprovados', () => {
    const message = resultMessage(group);
    expect(message).toContain('Código do grupo: ABC234');
    expect(message).toContain('Quando: 25/12/2099 às 19:00');
    expect(message).not.toContain('Itens para levar:');
  });
});
