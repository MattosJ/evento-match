import crypto from 'node:crypto';
import { Prisma, type Group, type User } from '../generated/prisma/client';
import {
  hasPendingInvite,
  normalizeEmail,
  RESTRICTED_GROUP_MESSAGE,
} from '../invites/invites.service';
import { HttpError } from '../lib/http-error';
import { prisma } from '../lib/prisma';
import {
  isSlotValidForRules,
  todayUtcDateStr,
  validateSlotRules,
  type SlotRules,
} from '../lib/slot-validation';
import type { AuthUser } from '../middleware/require-auth';
import { computeMatch, type MatchSlot } from '../match/compute-match';
import type { CreateGroupInput, SlotInput, UpdateGroupInput } from './groups.schemas';
import type {
  AvailabilityDTO,
  GroupDTO,
  GroupDetailsDTO,
  GroupMatchStatus,
  GroupMemberDTO,
  GroupPreviewDTO,
  GroupRole,
  GroupTopSlotDTO,
  GroupViewDTO,
  MyGroupDTO,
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
    creatorOnlyInvite: input.creatorOnlyInvite,
    itemApprovalMode: input.itemApprovalMode,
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
  user: Pick<AuthUser, 'id' | 'email'>,
  code: string,
): Promise<{ group: GroupDTO; joined: boolean }> {
  const group = await prisma.group.findUnique({ where: { code }, include: { owner: true } });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');

  const existing = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId: user.id } },
    select: { id: true },
  });
  if (existing) {
    if (group.creatorOnlyInvite) {
      // Consistência: se havia convite pendente para este e-mail, considera aceito.
      await prisma.groupInvite.updateMany({
        where: { groupId: group.id, email: normalizeEmail(user.email), status: 'PENDING' },
        data: { status: 'ACCEPTED' },
      });
    }
    return { group: toGroupDTO(group, group.owner), joined: false };
  }

  let inviteId: string | null = null;
  if (group.creatorOnlyInvite) {
    const invite = await prisma.groupInvite.findUnique({
      where: { groupId_email: { groupId: group.id, email: normalizeEmail(user.email) } },
      select: { id: true, status: true },
    });
    if (!invite || invite.status !== 'PENDING') {
      throw new HttpError(403, RESTRICTED_GROUP_MESSAGE);
    }
    inviteId = invite.id;
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.groupMember.create({ data: { groupId: group.id, userId: user.id } });
      if (inviteId !== null) {
        await tx.groupInvite.update({ where: { id: inviteId }, data: { status: 'ACCEPTED' } });
      }
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Entrou em paralelo; tratamos como já-membro (operação idempotente).
    if (inviteId !== null) {
      await prisma.groupInvite.updateMany({
        where: { id: inviteId, status: 'PENDING' },
        data: { status: 'ACCEPTED' },
      });
    }
  }

  return { group: toGroupDTO(group, group.owner), joined: true };
}

/* -------------------------- detalhes + match -------------------------- */

async function getGroupDetails(code: string): Promise<GroupDetailsDTO> {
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
  const memberIds = new Set(members.map((member) => member.userId));
  const rules = toSlotRules(group);
  // Slots legados fora da janela/vencidos não entram nos detalhes nem no ranking.
  const availabilities: AvailabilityDTO[] = group.availabilities
    .filter(
      (availability) =>
        memberIds.has(availability.userId) &&
        isSlotValidForRules(rules, availability.dateStr, availability.hourSlot),
    )
    .map((availability) => ({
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
      rules,
    }),
  };
}

/* ---------------------- prévia para não-membros ---------------------- */

/**
 * Visão do grupo conforme o usuário da sessão:
 * - membro autenticado → visão completa (inalterada);
 * - visitante ou autenticado não-membro → prévia anonimizada, sem dados de participantes.
 */
export async function getGroupView(
  code: string,
  user?: Pick<AuthUser, 'id' | 'email'>,
): Promise<GroupViewDTO> {
  if (user !== undefined) {
    const membership = await prisma.groupMember.findFirst({
      where: { userId: user.id, group: { code } },
      select: { id: true },
    });
    if (membership) return getGroupDetails(code);
  }
  return getGroupPreview(code, user?.email);
}

/**
 * Busca apenas o necessário para montar o ranking e devolve somente
 * rank + data/horário: nunca inclui membros, nomes, contagens ou votos.
 */
async function getGroupPreview(
  code: string,
  userEmail?: string,
): Promise<GroupPreviewDTO> {
  const group = await prisma.group.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      title: true,
      description: true,
      mode: true,
      matchRule: true,
      startDate: true,
      endDate: true,
      slotStartHour: true,
      slotEndHour: true,
      status: true,
      creatorOnlyInvite: true,
      members: { select: { userId: true } },
      availabilities: { select: { userId: true, dateStr: true, hourSlot: true } },
    },
  });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');

  const memberIds = new Set(group.members.map((member) => member.userId));
  const rules = toSlotRules(group);
  const availabilities = group.availabilities.filter(
    (availability) =>
      memberIds.has(availability.userId) &&
      isSlotValidForRules(rules, availability.dateStr, availability.hourSlot),
  );
  const match = computeMatch({
    mode: group.mode,
    matchRule: group.matchRule,
    members: group.members.map((member) => ({ id: member.userId, name: '' })),
    availabilities,
    rules,
  });

  let canJoin = !group.creatorOnlyInvite;
  if (!canJoin && userEmail !== undefined) {
    canJoin = await hasPendingInvite(group.id, userEmail);
  }

  return {
    preview: true,
    group: {
      id: group.id,
      name: group.title,
      description: group.description,
      code: group.code,
      mode: group.mode,
      matchRule: group.matchRule,
      status: group.status,
      creatorOnlyInvite: group.creatorOnlyInvite,
    },
    slots: match.slots.map((slot, index) => ({
      rank: index + 1,
      date: slot.dateStr,
      hourSlot: slot.hourSlot,
    })),
    canJoin,
  };
}

/* --------------------------- meus grupos --------------------------- */

export async function getMyGroups(userId: string): Promise<MyGroupDTO[]> {
  const memberships = await prisma.groupMember.findMany({
    where: { userId },
    include: {
      group: {
        include: {
          owner: { select: { id: true, name: true, avatarUrl: true } },
          members: {
            orderBy: { joinedAt: 'asc' },
            select: {
              userId: true,
              joinedAt: true,
              user: { select: { name: true } },
            },
          },
          availabilities: { select: { userId: true, dateStr: true, hourSlot: true } },
        },
      },
    },
  });

  const summaries = memberships.map(({ group }) => {
    const members = group.members.map((member) => ({
      id: member.userId,
      name: member.user.name,
    }));
    const memberIds = new Set(members.map((member) => member.id));
    const rules = toSlotRules(group);
    const availabilities = group.availabilities.filter(
      (availability) =>
        memberIds.has(availability.userId) &&
        isSlotValidForRules(rules, availability.dateStr, availability.hourSlot),
    );

    const match = computeMatch({
      mode: group.mode,
      matchRule: group.matchRule,
      members,
      availabilities,
      rules,
    });

    const membersCount = members.length;
    const respondedCount = new Set(availabilities.map((availability) => availability.userId)).size;
    const confirmed = group.status === 'CONFIRMED';
    const matched = confirmed || match.slots.some((slot) => slot.isMatch);
    const matchStatus: GroupMatchStatus = matched
      ? 'matched'
      : respondedCount > 0
        ? 'partial'
        : 'pending';

    const latestJoin = group.members.reduce(
      (latest, member) => Math.max(latest, member.joinedAt.getTime()),
      0,
    );
    const updatedAt = new Date(Math.max(group.createdAt.getTime(), latestJoin)).toISOString();
    const role: GroupRole = group.ownerId === userId ? 'owner' : 'member';

    return {
      ...toGroupDTO(group, group.owner),
      inviteCode: group.code,
      role,
      membersCount,
      respondedCount,
      matchStatus,
      topSlot: buildTopSlot(group.confirmedSlot, confirmed, match.slots),
      updatedAt,
    } satisfies MyGroupDTO;
  });

  return summaries.sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title),
  );
}

/* --------------------------- disponibilidade -------------------------- */

export async function replaceAvailability(
  userId: string,
  code: string,
  slots: SlotInput[],
): Promise<GroupDetailsDTO> {
  const group = await prisma.group.findUnique({ where: { code } });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');

  const rows = normalizeSlots(group, slots).map((slot) => ({
    groupId: group.id,
    userId,
    dateStr: slot.dateStr,
    hourSlot: slot.hourSlot,
  }));

  await runSerializableWithRetry(async () => {
    await prisma.$transaction(
      async (tx) => {
        const membership = await tx.groupMember.findUnique({
          where: { groupId_userId: { groupId: group.id, userId } },
          select: { id: true },
        });
        if (!membership) throw new HttpError(403, 'Você não é membro deste grupo');

        await tx.availability.deleteMany({ where: { groupId: group.id, userId } });
        if (rows.length > 0) {
          await tx.availability.createMany({ data: rows });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  });

  return getGroupDetails(code);
}

/* ------------------------------ confirmação --------------------------- */

export async function confirmSlot(userId: string, code: string, slot: SlotInput): Promise<GroupDTO> {
  const group = await prisma.group.findUnique({ where: { code }, include: { owner: true } });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');
  if (group.ownerId !== userId) {
    throw new HttpError(403, 'Apenas o criador do grupo pode confirmar o slot');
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

/* ---------------------------- gerenciamento --------------------------- */

/** Atualiza os campos editáveis do grupo (somente o criador). */
export async function updateGroup(
  userId: string,
  groupId: string,
  input: UpdateGroupInput,
): Promise<GroupDTO> {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: { id: true, ownerId: true },
  });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');
  if (group.ownerId !== userId) {
    throw new HttpError(403, 'Apenas o criador do grupo pode editá-lo');
  }

  const data: Prisma.GroupUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) {
    data.description = input.description === null || input.description.length === 0
      ? null
      : input.description;
  }
  if (input.itemApprovalMode !== undefined) data.itemApprovalMode = input.itemApprovalMode;

  const updated = await prisma.group.update({
    where: { id: group.id },
    data,
    include: { owner: true },
  });
  return toGroupDTO(updated, updated.owner);
}

/** Exclui o grupo e todos os dados dependentes (somente o criador). */
export async function deleteGroup(userId: string, groupId: string): Promise<void> {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: { id: true, ownerId: true },
  });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');
  if (group.ownerId !== userId) {
    throw new HttpError(403, 'Apenas o criador do grupo pode excluí-lo');
  }

  await prisma.$transaction(async (tx) => {
    // Os relacionamentos já possuem onDelete: Cascade no schema; a remoção
    // explícita em transação garante a limpeza mesmo se o schema mudar.
    await tx.availability.deleteMany({ where: { groupId: group.id } });
    await tx.groupInvite.deleteMany({ where: { groupId: group.id } });
    await tx.groupMember.deleteMany({ where: { groupId: group.id } });
    await tx.group.delete({ where: { id: group.id } });
  });
}

/** Sai do grupo removendo as disponibilidades e a participação (não-criador). */
export async function leaveGroup(userId: string, groupId: string): Promise<void> {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: { id: true, ownerId: true },
  });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');
  if (group.ownerId === userId) {
    throw new HttpError(400, 'O criador não pode sair do grupo; exclua o grupo');
  }

  await runSerializableWithRetry(async () => {
    await prisma.$transaction(
      async (tx) => {
        const membership = await tx.groupMember.findUnique({
          where: { groupId_userId: { groupId: group.id, userId } },
          select: { id: true },
        });
        if (!membership) throw new HttpError(403, 'Você não é membro deste grupo');

        await tx.availability.deleteMany({ where: { groupId: group.id, userId } });
        await tx.groupMember.delete({ where: { id: membership.id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  });
}

/* ------------------------------- helpers ------------------------------ */

function generateCode(length = CODE_LENGTH): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    // randomInt usa rejeição de amostras (sem viés modular de `byte % 31`).
    code += CODE_ALPHABET.charAt(crypto.randomInt(0, CODE_ALPHABET.length));
  }
  return code;
}

/** Regras de validação de slots derivadas do grupo (janela, grade e hoje). */
function toSlotRules(
  group: Pick<Group, 'mode' | 'startDate' | 'endDate' | 'slotStartHour' | 'slotEndHour'>,
  today: string = todayUtcDateStr(),
): SlotRules {
  return {
    mode: group.mode,
    startDate: toDateStr(group.startDate),
    endDate: toDateStr(group.endDate),
    slotStartHour: group.slotStartHour,
    slotEndHour: group.slotEndHour,
    today,
  };
}

/** Valida cada slot contra o modo/config do grupo e remove duplicados. */
function normalizeSlots(
  group: Group,
  slots: SlotInput[],
): Array<{ dateStr: string; hourSlot: string | null }> {
  const unique = new Map<string, { dateStr: string; hourSlot: string | null }>();
  const rules = toSlotRules(group);

  for (const slot of slots) {
    const hourSlot = slot.hourSlot ?? null;
    const error = validateSlotRules(rules, slot.dateStr, hourSlot);
    if (error !== null) throw new HttpError(400, error);

    unique.set(`${slot.dateStr}T${hourSlot ?? ''}`, { dateStr: slot.dateStr, hourSlot });
  }

  return [...unique.values()];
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
    description: group.description,
    mode: group.mode,
    matchRule: group.matchRule,
    startDate: toDateStr(group.startDate),
    endDate: toDateStr(group.endDate),
    slotStartHour: group.slotStartHour,
    slotEndHour: group.slotEndHour,
    status: group.status,
    creatorOnlyInvite: group.creatorOnlyInvite,
    itemApprovalMode: group.itemApprovalMode,
    confirmedSlot: group.confirmedSlot,
    owner: { id: owner.id, name: owner.name, avatarUrl: owner.avatarUrl },
    createdAt: group.createdAt.toISOString(),
  };
}

function buildTopSlot(
  confirmedSlot: string | null,
  confirmed: boolean,
  slots: MatchSlot[],
): GroupTopSlotDTO | null {
  const best = slots[0];
  if (!confirmed || confirmedSlot === null) {
    return best ? toTopSlotDTO(best) : null;
  }

  const [dateStr, hourSlot] = confirmedSlot.split('T');
  if (!dateStr) return best ? toTopSlotDTO(best) : null;

  const normalizedHour = hourSlot ?? null;
  const matching = slots.find(
    (slot) => slot.dateStr === dateStr && slot.hourSlot === normalizedHour,
  );
  return {
    dateStr,
    hourSlot: normalizedHour,
    count: matching?.count ?? 0,
    isMatch: true,
  };
}

function toTopSlotDTO(slot: MatchSlot): GroupTopSlotDTO {
  return {
    dateStr: slot.dateStr,
    hourSlot: slot.hourSlot,
    count: slot.count,
    isMatch: slot.isMatch,
  };
}

const MAX_SERIALIZABLE_ATTEMPTS = 3;

/**
 * Repete a operação quando o PostgreSQL aborta uma transação Serializable
 * por conflito de serialização/deadlock (P2034).
 */
async function runSerializableWithRetry<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isSerializationFailure(error) || attempt >= MAX_SERIALIZABLE_ATTEMPTS) throw error;
    }
  }
}

function isSerializationFailure(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
