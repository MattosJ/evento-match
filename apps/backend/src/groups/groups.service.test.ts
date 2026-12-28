import { beforeEach, describe, expect, it, vi } from 'vitest';
import { joinGroup } from './groups.service';

const txMock = vi.hoisted(() => ({
  groupMember: {
    create: vi.fn(),
  },
  groupInvite: {
    update: vi.fn(),
  },
}));

const prismaMock = vi.hoisted(() => ({
  group: { findUnique: vi.fn() },
  groupMember: { findUnique: vi.fn() },
  groupInvite: {
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({ prisma: prismaMock }));

const owner = { id: 'owner-1', name: 'Owner', avatarUrl: null };

function makeGroup(overrides: Record<string, unknown> = {}) {
  return {
    id: 'group-1',
    code: 'ABC234',
    title: 'Confraternização',
    description: null,
    mode: 'DAY',
    matchRule: 'ALL',
    startDate: null,
    endDate: null,
    slotStartHour: 8,
    slotEndHour: 22,
    status: 'OPEN',
    creatorOnlyInvite: true,
    itemApprovalMode: 'CREATOR_OR_MAJORITY',
    confirmedSlot: null,
    ownerId: 'owner-1',
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    owner,
    ...overrides,
  };
}

describe('grupos: F-04 (convite pendente para entrar em grupo restrito)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    txMock.groupMember.create.mockReset();
    txMock.groupInvite.update.mockReset();
    prismaMock.$transaction.mockImplementation(
      async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    );
    prismaMock.groupMember.findUnique.mockResolvedValue(null);
    txMock.groupMember.create.mockResolvedValue({ id: 'member-1' });
    txMock.groupInvite.update.mockResolvedValue({ id: 'invite-1', status: 'ACCEPTED' });
    prismaMock.groupInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.group.findUnique.mockResolvedValue(makeGroup());
  });

  it('bloqueia ex-membro com convite ACCEPTED de reentrar via joinGroup', async () => {
    prismaMock.groupInvite.findUnique.mockResolvedValue({
      id: 'invite-1',
      status: 'ACCEPTED',
    });

    await expect(
      joinGroup({ id: 'ex-member', email: 'user@example.com' }, 'ABC234'),
    ).rejects.toMatchObject({ status: 403 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('bloqueia convite DECLINED e permite entrar com convite PENDING marcando-o ACCEPTED', async () => {
    prismaMock.groupInvite.findUnique.mockResolvedValue({
      id: 'invite-1',
      status: 'DECLINED',
    });
    await expect(
      joinGroup({ id: 'user-1', email: 'user@example.com' }, 'ABC234'),
    ).rejects.toMatchObject({ status: 403 });

    prismaMock.groupInvite.findUnique.mockResolvedValue({
      id: 'invite-1',
      status: 'PENDING',
    });
    const result = await joinGroup({ id: 'user-1', email: 'user@example.com' }, 'ABC234');
    expect(result.joined).toBe(true);
    expect(txMock.groupMember.create).toHaveBeenCalledWith({
      data: { groupId: 'group-1', userId: 'user-1' },
    });
    expect(txMock.groupInvite.update).toHaveBeenCalledWith({
      where: { id: 'invite-1' },
      data: { status: 'ACCEPTED' },
    });
  });

  it('mantém membro atual entrando normalmente como já-membro', async () => {
    prismaMock.groupMember.findUnique.mockResolvedValue({ id: 'membership-1' });
    const result = await joinGroup({ id: 'owner-1', email: 'owner@example.com' }, 'ABC234');
    expect(result.joined).toBe(false);
    expect(prismaMock.groupInvite.updateMany).toHaveBeenCalled();
  });
});
