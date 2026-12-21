import crypto from 'node:crypto';
import { Prisma, type Group, type User } from '@prisma/client';
import { HttpError } from '../lib/http-error';
import { prisma } from '../lib/prisma';
import type { AuthUser } from '../middleware/require-auth';
import { computeMatch } from '../match/compute-match';
import type { CreateGroupInput, SlotInput } from './groups.schemas';
import type {
  AvailabilityDTO,
  GroupDTO,
  GroupDetailsDTO,
  GroupMemberDTO,
} from './groups.types';

const CODE_LENGTH = 6;
/** Alfabeto sem caracteres visualmente ambíguos (0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_CODE_ATTEMPTS = 5;

/* ------------------------------ criação ------------------------------ */

export async function createGroup(owner: AuthUser, input: CreateGroupInput): Promise<GroupDTO> {
  const data = {
    title: input.title,
    mode: input.mode,
    matchRule: input.matchRule,
    startDate: input.startDate ? parseDateStr(input.startDate) : null,
    endDate: input.endDate ? parseDateStr(input.endDate) : null,
    slotStartHour: input.slotStartHour,
    slotEndHour: input.slotEndHour,
    ownerId: owner.id,
  };

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateCode();
    try {
      const group = await prisma.$transaction(async (tx) => {
        const created = await tx.group.create({ data: { ...data, code } });
        // O criador entra no grupo automaticamente como membro.
        await tx.groupMember.create({ data: { groupId: created.id, userId: owner.id } });
        return created;
      });
      return toGroupDTO(group, owner);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Colisão de code: tenta outro (improvável: 31^6 combinações).
    }
  }

  throw new HttpError(500, 'Não foi possível gerar um código único para o grupo');
}

/* ------------------------------- join -------------------------------- */

export async function joinGroup(
  userId: string,
  code: string,
): Promise<{ group: GroupDTO; joined: boolean }> {
  const group = await prisma.group.findUnique({ where: { code }, include: { owner: true } });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');

  const existing = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId } },
    select: { id: true },
  });
  if (existing) {
    return { group: toGroupDTO(group, group.owner), joined: false };
  }

  try {
    await prisma.groupMember.create({ data: { groupId: group.id, userId } });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Entrou em paralelo; tratamos como já-membro (operação idempotente).
  }

  return { group: toGroupDTO(group, group.owner), joined: true };
}

/* -------------------------- detalhes + match -------------------------- */

export async function getGroupDetails(code: string): Promise<GroupDetailsDTO> {
  const group = await prisma.group.findUnique({
    where: { code },
    include: {
      owner: true,
      members: {
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: { id: true, name: true, avatarUrl: true } } },
      },
      availabilities: { select: { userId: true, dateStr: true, hourSlot: true } },
    },
  });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');

  const members: GroupMemberDTO[] = group.members.map((member) => ({
    userId: member.userId,
    name: member.user.name,
    avatarUrl: member.user.avatarUrl,
    joinedAt: member.joinedAt.toISOString(),
  }));
  const availabilities: AvailabilityDTO[] = group.availabilities.map((availability) => ({
    userId: availability.userId,
    dateStr: availability.dateStr,
    hourSlot: availability.hourSlot,
  }));

  return {
    group: toGroupDTO(group, group.owner),
    members,
    availabilities,
    match: computeMatch({
      mode: group.mode,
      matchRule: group.matchRule,
      members: members.map((member) => ({ id: member.userId, name: member.name })),
      availabilities,
    }),
  };
}

/* --------------------------- disponibilidade -------------------------- */

export async function replaceAvailability(
  userId: string,
  code: string,
  slots: SlotInput[],
): Promise<GroupDetailsDTO> {
  const group = await prisma.group.findUnique({ where: { code } });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId } },
    select: { id: true },
  });
  if (!membership) throw new HttpError(403, 'Você não é membro deste grupo');

  const rows = normalizeSlots(group, slots).map((slot) => ({
    groupId: group.id,
    userId,
    dateStr: slot.dateStr,
    hourSlot: slot.hourSlot,
  }));

  await prisma.$transaction(async (tx) => {
    await tx.availability.deleteMany({ where: { groupId: group.id, userId } });
    if (rows.length > 0) {
      await tx.availability.createMany({ data: rows });
    }
  });

  return getGroupDetails(code);
}

/* ------------------------------ confirmação --------------------------- */

export async function confirmSlot(userId: string, code: string, slot: SlotInput): Promise<GroupDTO> {
  const group = await prisma.group.findUnique({ where: { code }, include: { owner: true } });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');
  if (group.ownerId !== userId) {
    throw new HttpError(403, 'Apenas o dono do grupo pode confirmar o slot');
  }

  const [normalized] = normalizeSlots(group, [slot]);
  if (!normalized) throw new HttpError(400, 'Slot inválido');

  const confirmedSlot = normalized.hourSlot
    ? `${normalized.dateStr}T${normalized.hourSlot}`
    : normalized.dateStr;

  const updated = await prisma.group.update({
    where: { id: group.id },
    data: { status: 'CONFIRMED', confirmedSlot },
    include: { owner: true },
  });
  return toGroupDTO(updated, updated.owner);
}

/* ------------------------------- helpers ------------------------------ */

function generateCode(length = CODE_LENGTH): string {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (const byte of bytes) {
    code += CODE_ALPHABET.charAt(byte % CODE_ALPHABET.length);
  }
  return code;
}

/** Valida cada slot contra o modo/config do grupo e remove duplicados. */
function normalizeSlots(
  group: Group,
  slots: SlotInput[],
): Array<{ dateStr: string; hourSlot: string | null }> {
  const unique = new Map<string, { dateStr: string; hourSlot: string | null }>();

  for (const slot of slots) {
    let hourSlot: string | null = null;
    if (group.mode === 'DAY_TIME') {
      if (slot.hourSlot === null || slot.hourSlot === undefined) {
        throw new HttpError(400, 'hourSlot é obrigatório no modo DAY_TIME');
      }
      hourSlot = slot.hourSlot;
    } else if (slot.hourSlot !== null && slot.hourSlot !== undefined) {
      throw new HttpError(400, 'hourSlot não deve ser informado no modo DAY');
    }

    validateSlotAgainstGroup(group, slot.dateStr, hourSlot);
    unique.set(`${slot.dateStr}T${hourSlot ?? ''}`, { dateStr: slot.dateStr, hourSlot });
  }

  return [...unique.values()];
}

function validateSlotAgainstGroup(group: Group, dateStr: string, hourSlot: string | null): void {
  const startDate = toDateStr(group.startDate);
  const endDate = toDateStr(group.endDate);
  if (startDate !== null && dateStr < startDate) {
    throw new HttpError(400, `Data ${dateStr} é anterior ao início do grupo`);
  }
  if (endDate !== null && dateStr > endDate) {
    throw new HttpError(400, `Data ${dateStr} é posterior ao fim do grupo`);
  }
  if (hourSlot !== null) {
    const hour = Number(hourSlot.slice(0, 2));
    if (hour < group.slotStartHour || hour >= group.slotEndHour) {
      throw new HttpError(
        400,
        `Horário ${hourSlot} fora do intervalo permitido (${group.slotStartHour}:00–${group.slotEndHour}:00)`,
      );
    }
  }
}

function parseDateStr(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function toDateStr(date: Date | null): string | null {
  return date === null ? null : date.toISOString().slice(0, 10);
}

function toGroupDTO(
  group: Group,
  owner: Pick<User, 'id' | 'name' | 'avatarUrl'>,
): GroupDTO {
  return {
    id: group.id,
    code: group.code,
    title: group.title,
    mode: group.mode,
    matchRule: group.matchRule,
    startDate: toDateStr(group.startDate),
    endDate: toDateStr(group.endDate),
    slotStartHour: group.slotStartHour,
    slotEndHour: group.slotEndHour,
    status: group.status,
    confirmedSlot: group.confirmedSlot,
    owner: { id: owner.id, name: owner.name, avatarUrl: owner.avatarUrl },
    createdAt: group.createdAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
