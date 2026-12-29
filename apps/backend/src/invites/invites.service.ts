import { Prisma, type GroupInvite } from '../generated/prisma/client';
import type {
  GroupInviteDTO,
  PendingInviteDTO,
} from '../groups/groups.types';
import { HttpError } from '../lib/http-error';
import { prisma } from '../lib/prisma';

export const RESTRICTED_GROUP_MESSAGE =
  'Este grupo é restrito a convidados autorizados pelo criador.';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function hasPendingInvite(groupId: string, userEmail: string): Promise<boolean> {
  const invite = await prisma.groupInvite.findUnique({
    where: { groupId_email: { groupId, email: normalizeEmail(userEmail) } },
    select: { status: true },
  });
  return invite?.status === 'PENDING';
}

async function requireOwnedRestrictedGroup(ownerId: string, groupId: string) {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: { id: true, ownerId: true, creatorOnlyInvite: true },
  });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');
  if (group.ownerId !== ownerId) {
    throw new HttpError(403, 'Apenas o criador do grupo pode gerenciar convites');
  }
  if (!group.creatorOnlyInvite) {
    throw new HttpError(400, 'Este grupo não está restrito a convidados do criador');
  }
  return group;
}

export async function listGroupInvites(
  ownerId: string,
  groupId: string,
): Promise<GroupInviteDTO[]> {
  await requireOwnedRestrictedGroup(ownerId, groupId);
  const invites = await prisma.groupInvite.findMany({
    where: { groupId },
    orderBy: { createdAt: 'desc' },
  });
  return invites.map(toGroupInviteDTO);
}

export async function createGroupInvite(
  ownerId: string,
  groupId: string,
  rawEmail: string,
): Promise<GroupInviteDTO> {
  const group = await requireOwnedRestrictedGroup(ownerId, groupId);
  const email = normalizeEmail(rawEmail);

  const existingMember = await prisma.groupMember.findFirst({
    where: {
      groupId: group.id,
      user: { email: { equals: email, mode: 'insensitive' } },
    },
    select: { id: true },
  });
  if (existingMember) {
    throw new HttpError(409, 'Este e-mail já pertence a um membro do grupo');
  }

  const existingInvite = await prisma.groupInvite.findUnique({
    where: { groupId_email: { groupId: group.id, email } },
  });
  if (existingInvite) {
    if (existingInvite.status === 'PENDING') {
      throw new HttpError(409, 'Já existe um convite pendente para este e-mail');
    }
    // Convite recusado ou aceito por quem não é mais membro pode ser reenviado
    // reutilizando o registro (unique por grupo+e-mail).
    const renewed = await prisma.groupInvite.update({
      where: { id: existingInvite.id },
      data: { status: 'PENDING', invitedById: ownerId },
    });
    return toGroupInviteDTO(renewed);
  }

  try {
    const invite = await prisma.groupInvite.create({
      data: {
        groupId: group.id,
        email,
        status: 'PENDING',
        invitedById: ownerId,
      },
    });
    return toGroupInviteDTO(invite);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'Já existe um convite pendente para este e-mail');
    }
    throw error;
  }
}

export async function revokeGroupInvite(
  ownerId: string,
  groupId: string,
  inviteId: string,
): Promise<void> {
  await requireOwnedRestrictedGroup(ownerId, groupId);
  const invite = await prisma.groupInvite.findFirst({
    where: { id: inviteId, groupId },
    select: { id: true, status: true },
  });
  if (!invite) throw new HttpError(404, 'Convite não encontrado');
  if (invite.status !== 'PENDING') {
    throw new HttpError(400, 'Apenas convites pendentes podem ser removidos');
  }
  await prisma.groupInvite.delete({ where: { id: invite.id } });
}

export async function listPendingInvites(
  userId: string,
  userEmail: string,
): Promise<PendingInviteDTO[]> {
  const email = normalizeEmail(userEmail);
  const invites = await prisma.groupInvite.findMany({
    where: {
      email,
      status: 'PENDING',
      group: { members: { none: { userId } } },
    },
    include: {
      group: {
        select: {
          id: true,
          title: true,
          code: true,
          mode: true,
          matchRule: true,
          owner: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return invites.map((invite) => ({
    inviteId: invite.id,
    groupId: invite.group.id,
    groupName: invite.group.title,
    groupCode: invite.group.code,
    mode: invite.group.mode,
    matchRule: invite.group.matchRule,
    ownerName: invite.group.owner.name,
  }));
}

export async function acceptInvite(
  userId: string,
  userEmail: string,
  inviteId: string,
): Promise<GroupInviteDTO> {
  const invite = await getInviteForUser(userEmail, inviteId);
  if (invite.status === 'DECLINED') {
    throw new HttpError(409, 'Este convite foi recusado');
  }
  if (invite.status === 'ACCEPTED') {
    const existingMember = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: invite.groupId, userId } },
      select: { id: true },
    });
    if (!existingMember) {
      throw new HttpError(409, 'Este convite não está mais pendente');
    }
    return toGroupInviteDTO(invite);
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.groupMember.upsert({
      where: { groupId_userId: { groupId: invite.groupId, userId } },
      create: { groupId: invite.groupId, userId },
      update: {},
    });
    return tx.groupInvite.update({
      where: { id: invite.id },
      data: { status: 'ACCEPTED' },
    });
  });
  return toGroupInviteDTO(updated);
}

export async function declineInvite(
  userEmail: string,
  inviteId: string,
): Promise<GroupInviteDTO> {
  const invite = await getInviteForUser(userEmail, inviteId);
  if (invite.status === 'ACCEPTED') {
    throw new HttpError(409, 'Este convite já foi aceito');
  }
  if (invite.status === 'DECLINED') {
    return toGroupInviteDTO(invite);
  }

  const updated = await prisma.groupInvite.update({
    where: { id: invite.id },
    data: { status: 'DECLINED' },
  });
  return toGroupInviteDTO(updated);
}

async function getInviteForUser(userEmail: string, inviteId: string): Promise<GroupInvite> {
  const invite = await prisma.groupInvite.findUnique({ where: { id: inviteId } });
  if (!invite) throw new HttpError(404, 'Convite não encontrado');
  if (invite.email !== normalizeEmail(userEmail)) {
    throw new HttpError(403, 'Este convite não pertence ao seu e-mail');
  }
  return invite;
}

function toGroupInviteDTO(invite: GroupInvite): GroupInviteDTO {
  return {
    id: invite.id,
    groupId: invite.groupId,
    email: invite.email,
    status: invite.status,
    invitedById: invite.invitedById,
    createdAt: invite.createdAt.toISOString(),
    updatedAt: invite.updatedAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
