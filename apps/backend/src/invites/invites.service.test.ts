import { beforeEach, describe, expect, it, vi } from 'vitest';
import { acceptInvite, createGroupInvite } from './invites.service';

const txMock = vi.hoisted(() => ({
  groupMember: { upsert: vi.fn() },
  groupInvite: { update: vi.fn() },
}));

const prismaMock = vi.hoisted(() => ({
  group: { findUnique: vi.fn() },
  groupMember: { findFirst: vi.fn(), findUnique: vi.fn() },
  groupInvite: { findUnique: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({ prisma: prismaMock }));

function makeInvite(overrides: Record<string, unknown> = {}) {
  return {
    id: 'invite-1',
    groupId: 'group-1',
    email: 'user@example.com',
    status: 'ACCEPTED',
    invitedById: 'owner-1',
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}

function resetMocks(): void {
  vi.resetAllMocks();
  txMock.groupMember.upsert.mockReset();
  txMock.groupInvite.update.mockReset();
  prismaMock.$transaction.mockImplementation(
    async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  );
  txMock.groupMember.upsert.mockResolvedValue({ id: 'membership-1' });
  txMock.groupInvite.update.mockResolvedValue(makeInvite());
  prismaMock.group.findUnique.mockResolvedValue({
    id: 'group-1',
    ownerId: 'owner-1',
    creatorOnlyInvite: true,
  });
  prismaMock.groupMember.findFirst.mockResolvedValue(null);
  prismaMock.groupMember.findUnique.mockResolvedValue(null);
  prismaMock.groupInvite.update.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => makeInvite(data),
  );
}

describe('convites: F-04 (somente convite PENDING para não-membro)', () => {
  beforeEach(() => {
    resetMocks();
  });

  it('bloqueia ex-membro (não-membro) ao tentar aceitar convite ACCEPTED', async () => {
    prismaMock.groupInvite.findUnique.mockResolvedValue(makeInvite({ status: 'ACCEPTED' }));
    prismaMock.groupMember.findUnique.mockResolvedValue(null);

    await expect(acceptInvite('ex-member', 'user@example.com', 'invite-1')).rejects.toMatchObject({
      status: 409,
    });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(txMock.groupMember.upsert).not.toHaveBeenCalled();
  });

  it('mantém aceite idempotente para membro atual com convite ACCEPTED', async () => {
    prismaMock.groupInvite.findUnique.mockResolvedValue(makeInvite({ status: 'ACCEPTED' }));
    prismaMock.groupMember.findUnique.mockResolvedValue({ id: 'membership-1' });

    const invite = await acceptInvite('owner-1', 'user@example.com', 'invite-1');
    expect(invite.status).toBe('ACCEPTED');
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('aceita convite PENDING e marca como ACCEPTED dentro da transação', async () => {
    prismaMock.groupInvite.findUnique.mockResolvedValue(makeInvite({ status: 'PENDING' }));

    const invite = await acceptInvite('user-1', 'user@example.com', 'invite-1');
    expect(invite.status).toBe('ACCEPTED');
    expect(txMock.groupMember.upsert).toHaveBeenCalled();
    expect(txMock.groupInvite.update).toHaveBeenCalledWith({
      where: { id: 'invite-1' },
      data: { status: 'ACCEPTED' },
    });
  });

  it('renova para PENDING convite ACCEPTED de quem não é mais membro', async () => {
    prismaMock.groupInvite.findUnique.mockResolvedValue(makeInvite({ status: 'ACCEPTED' }));

    const invite = await createGroupInvite('owner-1', 'group-1', 'User@Example.com');
    expect(invite.status).toBe('PENDING');
    expect(prismaMock.groupInvite.update).toHaveBeenCalledWith({
      where: { id: 'invite-1' },
      data: { status: 'PENDING', invitedById: 'owner-1' },
    });
  });

  it('continua recusando novo convite quando já existe convite PENDING', async () => {
    prismaMock.groupInvite.findUnique.mockResolvedValue(makeInvite({ status: 'PENDING' }));

    await expect(
      createGroupInvite('owner-1', 'group-1', 'user@example.com'),
    ).rejects.toMatchObject({ status: 409 });
  });
});
