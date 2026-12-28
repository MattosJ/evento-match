import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGroup } from './groups.service';

const txMock = vi.hoisted(() => ({
  group: { create: vi.fn() },
  groupMember: { create: vi.fn() },
}));

const prismaMock = vi.hoisted(() => ({
  $transaction: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({ prisma: prismaMock }));

const owner = {
  id: 'owner-1',
  name: 'Owner',
  email: 'owner@example.com',
  avatarUrl: null,
};

function makeCreatedGroup(code: string) {
  return {
    id: 'group-1',
    code,
    title: 'Evento',
    description: null,
    mode: 'DAY',
    matchRule: 'MAJORITY',
    startDate: null,
    endDate: null,
    slotStartHour: 8,
    slotEndHour: 22,
    status: 'OPEN',
    creatorOnlyInvite: false,
    itemApprovalMode: 'CREATOR_OR_MAJORITY',
    confirmedSlot: null,
    ownerId: 'owner-1',
    createdAt: new Date('2026-12-28T12:00:00.000Z'),
  };
}

describe('F-09: geração de código sem viés modular', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prismaMock.$transaction.mockImplementation(
      async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
    );
    txMock.groupMember.create.mockResolvedValue({ id: 'member-1' });
    txMock.group.create.mockImplementation(
      async ({ data }: { data: { code: string } }) => makeCreatedGroup(data.code),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('usa crypto.randomInt(0, 31) para cada caractere do código', async () => {
    const sequence = [0, 1, 2, 30, 29, 28];
    let index = 0;
    const randomIntSpy = vi
      .spyOn(crypto, 'randomInt')
      .mockImplementation(((min: number, max: number) => {
        expect(min).toBe(0);
        expect(max).toBe(31);
        return sequence[index++]!;
      }) as unknown as typeof crypto.randomInt);

    const group = await createGroup(owner, {
      title: 'Evento',
      mode: 'DAY',
      matchRule: 'MAJORITY',
      startDate: null,
      endDate: null,
      slotStartHour: 8,
      slotEndHour: 22,
      creatorOnlyInvite: false,
      itemApprovalMode: 'CREATOR_OR_MAJORITY',
    });

    expect(randomIntSpy).toHaveBeenCalledTimes(6);
    expect(group.code).toBe('ABC987');
    expect(txMock.group.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ code: 'ABC987' }),
      }),
    );
  });
});
