import { describe, expect, it } from 'vitest';
import { computeMatch } from './compute-match';

describe('computeMatch (F-05)', () => {
  it('ignora disponibilidades de usuários que não são membros ativos', () => {
    const result = computeMatch({
      mode: 'DAY',
      matchRule: 'ALL',
      members: [
        { id: 'member-1', name: 'Membro 1' },
        { id: 'member-2', name: 'Membro 2' },
      ],
      availabilities: [
        { userId: 'member-1', dateStr: '2026-12-25', hourSlot: null },
        { userId: 'ex-member-3', dateStr: '2026-12-25', hourSlot: null },
      ],
    });

    expect(result.totalMembers).toBe(2);
    expect(result.slots).toHaveLength(1);
    expect(result.slots[0]).toMatchObject({
      dateStr: '2026-12-25',
      count: 1,
      matchedUserIds: ['member-1'],
      isMatch: false,
    });
    expect(result.slots[0]?.missingUsers.map((member) => member.id)).toEqual(['member-2']);
  });

  it('ignora slots fora da janela, vencidos ou malformados quando regras são informadas', () => {
    const result = computeMatch({
      mode: 'DAY',
      matchRule: 'ALL',
      members: [
        { id: 'member-1', name: 'Membro 1' },
        { id: 'member-2', name: 'Membro 2' },
      ],
      availabilities: [
        { userId: 'member-1', dateStr: '2099-06-09', hourSlot: null },
        { userId: 'member-1', dateStr: '2099-06-15', hourSlot: null },
        { userId: 'member-2', dateStr: '2099-06-15', hourSlot: null },
        { userId: 'member-2', dateStr: '2099-06-21', hourSlot: null },
        { userId: 'member-1', dateStr: '2026-02-31', hourSlot: null },
        { userId: 'member-1', dateStr: '2099-06-16', hourSlot: '19:00' },
      ],
      rules: {
        startDate: '2099-06-10',
        endDate: '2099-06-20',
        today: '2099-06-01',
      },
    });

    expect(result.slots).toHaveLength(1);
    expect(result.slots[0]).toMatchObject({
      dateStr: '2099-06-15',
      hourSlot: null,
      count: 2,
      isMatch: true,
    });
  });

  it('descarta slots vencidos e horários fora da grade no modo DAY_TIME', () => {
    const result = computeMatch({
      mode: 'DAY_TIME',
      matchRule: 'MAJORITY',
      members: [
        { id: 'member-1', name: 'Membro 1' },
        { id: 'member-2', name: 'Membro 2' },
      ],
      availabilities: [
        { userId: 'member-1', dateStr: '2099-06-14', hourSlot: '19:00' },
        { userId: 'member-1', dateStr: '2099-06-15', hourSlot: '19:00' },
        { userId: 'member-2', dateStr: '2099-06-15', hourSlot: '19:00' },
        { userId: 'member-2', dateStr: '2099-06-15', hourSlot: '22:00' },
        { userId: 'member-2', dateStr: '2099-06-15', hourSlot: null },
      ],
      rules: {
        startDate: '2099-06-10',
        endDate: '2099-06-20',
        slotStartHour: 8,
        slotEndHour: 22,
        today: '2099-06-15',
      },
    });

    expect(result.slots).toHaveLength(1);
    expect(result.slots[0]).toMatchObject({
      dateStr: '2099-06-15',
      hourSlot: '19:00',
      count: 2,
      isMatch: true,
    });
  });

  it('não deixa disponibilidade órfã aprovar maioria indevidamente', () => {
    const result = computeMatch({
      mode: 'DAY_TIME',
      matchRule: 'MAJORITY',
      members: [
        { id: 'member-1', name: 'Membro 1' },
        { id: 'member-2', name: 'Membro 2' },
        { id: 'member-3', name: 'Membro 3' },
      ],
      availabilities: [
        { userId: 'member-1', dateStr: '2026-12-25', hourSlot: '19:00' },
        { userId: 'ex-member-4', dateStr: '2026-12-25', hourSlot: '19:00' },
      ],
    });

    expect(result.slots[0]).toMatchObject({
      count: 1,
      matchedUserIds: ['member-1'],
      isMatch: false,
    });
  });
});
