import { Prisma } from '../generated/prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../lib/http-error';
import { getGroupView, leaveGroup, replaceAvailability } from './groups.service';

const txMock = vi.hoisted(() => ({
  availability: {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
  groupMember: {
    findUnique: vi.fn(),
    delete: vi.fn(),
  },
}));

const prismaMock = vi.hoisted(() => ({
  group: { findUnique: vi.fn() },
  groupMember: { findFirst: vi.fn(), findUnique: vi.fn() },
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

function makeDetailsGroup(overrides: Record<string, unknown> = {}) {
  return makeGroup({
    members: [
      {
        userId: 'owner-1',
        joinedAt: new Date('2026-12-01T10:00:00.000Z'),
        user: { id: 'owner-1', name: 'Owner', avatarUrl: null },
      },
      {
        userId: 'member-2',
        joinedAt: new Date('2026-12-02T10:00:00.000Z'),
        user: { id: 'member-2', name: 'Member 2', avatarUrl: null },
      },
    ],
    availabilities: [
      { userId: 'owner-1', dateStr: '2099-12-25', hourSlot: null },
      { userId: 'ghost-3', dateStr: '2099-12-25', hourSlot: null },
    ],
    ...overrides,
  });
}

function serializationError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('write conflict', {
    code: 'P2034',
    clientVersion: '6.19.3',
  });
}

function resetMocks(): void {
  vi.resetAllMocks();
  for (const group of Object.values(txMock)) {
    for (const fn of Object.values(group)) fn.mockReset();
  }
  prismaMock.$transaction.mockImplementation(
    async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
  );
  prismaMock.groupMember.findUnique.mockResolvedValue(null);
  txMock.groupMember.findUnique.mockResolvedValue({ id: 'member-1' });
  txMock.availability.deleteMany.mockResolvedValue({ count: 0 });
  txMock.availability.createMany.mockResolvedValue({ count: 0 });
  txMock.groupMember.delete.mockResolvedValue({ id: 'member-1' });
}

describe('grupos: F-05 (disponibilidades órfãs e atomicidade)', () => {
  beforeEach(() => {
    resetMocks();
  });

  it('filtra disponibilidades pelos membros ativos ao detalhar o grupo', async () => {
    prismaMock.group.findUnique.mockResolvedValue(makeDetailsGroup());
    prismaMock.groupMember.findFirst.mockResolvedValue({ id: 'membership-1' });

    const view = await getGroupView('ABC234', { id: 'owner-1', email: 'owner@example.com' });
    expect('availabilities' in view).toBe(true);
    if ('availabilities' in view) {
      expect(view.availabilities).toEqual([
        { userId: 'owner-1', dateStr: '2099-12-25', hourSlot: null },
      ]);
      expect(view.match.totalMembers).toBe(2);
      expect(view.match.slots[0]).toMatchObject({ count: 1, isMatch: false });
    }
  });

  it('usa transação Serializable com retry ao substituir disponibilidades', async () => {
    prismaMock.group.findUnique
      .mockResolvedValueOnce(makeGroup())
      .mockResolvedValueOnce(makeDetailsGroup());
    prismaMock.$transaction
      .mockRejectedValueOnce(serializationError())
      .mockImplementationOnce(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock));

    await replaceAvailability('member-1', 'ABC234', [
      { dateStr: '2099-12-25', hourSlot: null },
    ]);

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    expect(prismaMock.$transaction.mock.calls[1]?.[1]).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    expect(txMock.availability.deleteMany).toHaveBeenCalledWith({
      where: { groupId: 'group-1', userId: 'member-1' },
    });
    expect(txMock.availability.createMany).toHaveBeenCalledWith({
      data: [
        {
          groupId: 'group-1',
          userId: 'member-1',
          dateStr: '2099-12-25',
          hourSlot: null,
        },
      ],
    });
  });

  it('rejeita substituição de disponibilidade quando a checagem dentro da transação não encontra membership', async () => {
    prismaMock.group.findUnique.mockResolvedValueOnce(makeGroup());
    txMock.groupMember.findUnique.mockResolvedValue(null);

    await expect(
      replaceAvailability('ex-member', 'ABC234', [{ dateStr: '2099-12-25', hourSlot: null }]),
    ).rejects.toBeInstanceOf(HttpError);
    expect(txMock.availability.createMany).not.toHaveBeenCalled();
  });

  it('rejeita disponibilidade em data anterior ao início ou posterior ao fim do grupo', async () => {
    const group = makeGroup({
      startDate: new Date('2099-06-10T00:00:00.000Z'),
      endDate: new Date('2099-06-20T00:00:00.000Z'),
    });
    prismaMock.group.findUnique.mockResolvedValue(group);

    await expect(
      replaceAvailability('member-1', 'ABC234', [
        { dateStr: '2099-06-09', hourSlot: null },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      replaceAvailability('member-1', 'ABC234', [
        { dateStr: '2099-06-21', hourSlot: null },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('rejeita disponibilidade em data já passada ou inválida', async () => {
    prismaMock.group.findUnique.mockResolvedValue(makeGroup());

    await expect(
      replaceAvailability('member-1', 'ABC234', [
        { dateStr: '2000-01-01', hourSlot: null },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      replaceAvailability('member-1', 'ABC234', [
        { dateStr: '2026-02-31', hourSlot: null },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('rejeita horário fora do intervalo configurado no grupo', async () => {
    prismaMock.group.findUnique.mockResolvedValue(
      makeGroup({
        mode: 'DAY_TIME',
        startDate: new Date('2099-06-10T00:00:00.000Z'),
        endDate: new Date('2099-06-20T00:00:00.000Z'),
        slotStartHour: 8,
        slotEndHour: 22,
      }),
    );

    await expect(
      replaceAvailability('member-1', 'ABC234', [
        { dateStr: '2099-06-15', hourSlot: '22:00' },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      replaceAvailability('member-1', 'ABC234', [
        { dateStr: '2099-06-15', hourSlot: '07:00' },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('usa transação Serializable com retry ao sair do grupo', async () => {
    prismaMock.group.findUnique.mockResolvedValue(makeGroup());
    prismaMock.groupMember.findUnique.mockResolvedValue({ id: 'member-1' });
    prismaMock.$transaction
      .mockRejectedValueOnce(serializationError())
      .mockImplementationOnce(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock));

    await leaveGroup('member-2', 'group-1');

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    expect(prismaMock.$transaction.mock.calls[1]?.[1]).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    expect(txMock.groupMember.findUnique).toHaveBeenCalledWith({
      where: { groupId_userId: { groupId: 'group-1', userId: 'member-2' } },
      select: { id: true },
    });
    expect(txMock.availability.deleteMany).toHaveBeenCalledWith({
      where: { groupId: 'group-1', userId: 'member-2' },
    });
    expect(txMock.groupMember.delete).toHaveBeenCalledWith({ where: { id: 'member-1' } });
  });
});
