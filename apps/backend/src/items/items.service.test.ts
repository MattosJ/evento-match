import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../lib/http-error';
import { createEventItem } from './items.service';

const txMock = vi.hoisted(() => ({
  eventItem: { create: vi.fn() },
  eventItemVote: { create: vi.fn() },
}));

const prismaMock = vi.hoisted(() => ({
  group: { findUnique: vi.fn() },
  eventItem: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({ prisma: prismaMock }));

function makeGroup(overrides: Record<string, unknown> = {}) {
  return {
    id: 'group-1',
    ownerId: 'owner-1',
    itemApprovalMode: 'CREATOR_OR_MAJORITY',
    status: 'OPEN',
    confirmedSlot: null,
    members: [{ userId: 'owner-1' }, { userId: 'member-2' }],
    ...overrides,
  };
}

describe('itens: bloqueio de novos itens em grupo confirmado', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const fn of Object.values(txMock.eventItem)) fn.mockReset();
    for (const fn of Object.values(txMock.eventItemVote)) fn.mockReset();
    prismaMock.$transaction.mockImplementation(
      async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    );
    txMock.eventItem.create.mockResolvedValue({ id: 'item-1' });
    txMock.eventItemVote.create.mockResolvedValue({ id: 'vote-1' });
  });

  it('retorna 409 ao adicionar item em grupo CONFIRMED', async () => {
    prismaMock.group.findUnique.mockResolvedValue(
      makeGroup({ status: 'CONFIRMED', confirmedSlot: '2099-06-15' }),
    );

    const error = await createEventItem('group-1', 'owner-1', {
      name: 'Carvão',
      quantity: '2 kg',
    }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 409 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('mantém a criação normal em grupo aberto', async () => {
    prismaMock.group.findUnique.mockResolvedValue(makeGroup());
    prismaMock.eventItem.findUnique.mockResolvedValue({
      id: 'item-1',
      groupId: 'group-1',
      name: 'Carvão',
      quantity: '2 kg',
      createdAt: new Date('2026-12-28T12:00:00.000Z'),
      createdById: 'owner-1',
      createdBy: { id: 'owner-1', name: 'Owner', avatarUrl: null },
      isCreatorPrelist: true,
      creatorStatus: 'APPROVED',
      assignedToId: null,
      assignedTo: null,
      votes: [],
    });

    const item = await createEventItem('group-1', 'owner-1', {
      name: 'Carvão',
      quantity: '2 kg',
    });

    expect(item).toMatchObject({
      id: 'item-1',
      name: 'Carvão',
      quantity: '2 kg',
      effectiveStatus: 'APPROVED',
    });
    expect(txMock.eventItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: 'Carvão', quantity: '2 kg' }),
      }),
    );
  });
});
