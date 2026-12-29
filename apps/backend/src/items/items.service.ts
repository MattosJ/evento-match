import { Prisma } from '../generated/prisma/client';
import { HttpError } from '../lib/http-error';
import { prisma } from '../lib/prisma';
import type { CreateEventItemInput, ItemDecisionInput } from './items.schemas';
import type {
  EventItemDTO,
  EventItemsResponseDTO,
  ItemApprovalMode,
  ItemEffectiveStatus,
} from './items.types';

const ITEM_INCLUDE = {
  createdBy: { select: { id: true, name: true, avatarUrl: true } },
  assignedTo: { select: { id: true, name: true, avatarUrl: true } },
  votes: { select: { userId: true } },
} satisfies Prisma.EventItemInclude;

type EventItemWithRelations = Prisma.EventItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

interface GroupContext {
  groupId: string;
  ownerId: string;
  itemApprovalMode: ItemApprovalMode;
  status: 'OPEN' | 'CONFIRMED';
  confirmedSlot: string | null;
  memberIds: Set<string>;
  userId: string;
}

/* ------------------------------- listagem ------------------------------ */

export async function listEventItems(
  groupId: string,
  userId: string,
): Promise<EventItemsResponseDTO> {
  const ctx = await loadGroupContext(groupId, userId);
  const items = await prisma.eventItem.findMany({
    where: { groupId: ctx.groupId },
    include: ITEM_INCLUDE,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  return {
    itemApprovalMode: ctx.itemApprovalMode,
    items: items.map((item) => toItemDTO(item, ctx)),
  };
}

/* ------------------------------- criação ------------------------------- */

export async function createEventItem(
  groupId: string,
  userId: string,
  input: CreateEventItemInput,
): Promise<EventItemDTO> {
  const ctx = await loadGroupContext(groupId, userId);
  if (ctx.status === 'CONFIRMED' || ctx.confirmedSlot !== null) {
    throw new HttpError(
      409,
      'O evento já foi confirmado; a lista de itens está travada e não aceita novos itens',
    );
  }
  const isCreatorPrelist = ctx.ownerId === userId;

  const itemId = await prisma.$transaction(async (tx) => {
    const created = await tx.eventItem.create({
      data: {
        groupId: ctx.groupId,
        name: input.name,
        quantity: normalizeOptionalText(input.quantity),
        createdById: userId,
        isCreatorPrelist,
        // Pré-lista do criador já nasce aprovada; sugestões de membros nascem pendentes.
        creatorStatus: isCreatorPrelist ? 'APPROVED' : 'PENDING',
      },
      select: { id: true },
    });

    if (!isCreatorPrelist) {
      // O autor da sugestão já registra o voto inicial permanentemente.
      await tx.eventItemVote.create({ data: { itemId: created.id, userId } });
    }

    return created.id;
  });

  return getItemDTO(itemId, ctx);
}

/* -------------------------------- votação ------------------------------ */

export async function toggleItemVote(
  groupId: string,
  userId: string,
  itemId: string,
): Promise<EventItemDTO> {
  const ctx = await loadGroupContext(groupId, userId);
  const item = await prisma.eventItem.findFirst({
    where: { id: itemId, groupId: ctx.groupId },
    select: { id: true, isCreatorPrelist: true },
  });
  if (!item) throw new HttpError(404, 'Item não encontrado');
  if (item.isCreatorPrelist) {
    throw new HttpError(400, 'Itens da pré-lista não precisam de votação');
  }
  if (ctx.itemApprovalMode === 'CREATOR_ONLY') {
    throw new HttpError(400, 'Este grupo não permite votação de sugestões');
  }

  const existing = await prisma.eventItemVote.findUnique({
    where: { itemId_userId: { itemId: item.id, userId } },
    select: { id: true },
  });

  if (existing) {
    await prisma.eventItemVote.delete({ where: { id: existing.id } });
  } else {
    try {
      await prisma.eventItemVote.create({ data: { itemId: item.id, userId } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }

  return getItemDTO(item.id, ctx);
}

/* ------------------------------- decisão ------------------------------- */

export async function decideEventItem(
  groupId: string,
  userId: string,
  itemId: string,
  input: ItemDecisionInput,
): Promise<EventItemDTO> {
  const ctx = await loadGroupContext(groupId, userId);
  if (ctx.ownerId !== userId) {
    throw new HttpError(403, 'Apenas o criador do grupo pode decidir sobre sugestões');
  }

  const item = await prisma.eventItem.findFirst({
    where: { id: itemId, groupId: ctx.groupId },
    select: { id: true, isCreatorPrelist: true },
  });
  if (!item) throw new HttpError(404, 'Item não encontrado');
  if (ctx.itemApprovalMode === 'MAJORITY_ONLY') {
    throw new HttpError(
      400,
      'Neste modo a aprovação das sugestões é definida apenas pela votação dos membros',
    );
  }
  if (item.isCreatorPrelist) {
    throw new HttpError(400, 'Itens da pré-lista já estão aprovados');
  }

  await prisma.eventItem.update({
    where: { id: item.id },
    data: { creatorStatus: input.decision },
  });

  return getItemDTO(item.id, ctx);
}

/* ----------------------------- assumir item ----------------------------- */

export async function toggleItemAssignment(
  groupId: string,
  userId: string,
  itemId: string,
): Promise<EventItemDTO> {
  const ctx = await loadGroupContext(groupId, userId);
  const item = await prisma.eventItem.findFirst({
    where: { id: itemId, groupId: ctx.groupId },
    include: ITEM_INCLUDE,
  });
  if (!item) throw new HttpError(404, 'Item não encontrado');

  const dto = toItemDTO(item, ctx);
  if (dto.effectiveStatus !== 'APPROVED') {
    throw new HttpError(400, 'Apenas itens aprovados podem ser assumidos ou liberados');
  }
  if (item.assignedToId !== null && item.assignedToId !== userId) {
    throw new HttpError(409, 'Este item já foi assumido por outro membro');
  }

  if (item.assignedToId === userId) {
    await prisma.eventItem.update({
      where: { id: item.id },
      data: { assignedToId: null },
    });
  } else {
    const claimed = await prisma.eventItem.updateMany({
      where: { id: item.id, assignedToId: null },
      data: { assignedToId: userId },
    });
    if (claimed.count === 0) {
      throw new HttpError(409, 'Este item já foi assumido por outro membro');
    }
  }

  return getItemDTO(item.id, ctx);
}

/* ----------------------------- reabrir votação ----------------------------- */

/**
 * Coloca um item da lista oficial de volta na fila de votação (somente o criador
 * do grupo). Zera a decisão anterior do criador, remove o responsável atribuído e
 * limpa os votos para que os membros votem novamente do zero.
 */
export async function reopenItemVote(
  groupId: string,
  userId: string,
  itemId: string,
): Promise<EventItemDTO> {
  const ctx = await loadGroupContext(groupId, userId);
  if (ctx.ownerId !== userId) {
    throw new HttpError(403, 'Apenas o criador do grupo pode reabrir a votação de um item');
  }

  const item = await prisma.eventItem.findFirst({
    where: { id: itemId, groupId: ctx.groupId },
    select: { id: true, isCreatorPrelist: true, creatorStatus: true },
  });
  if (!item) throw new HttpError(404, 'Item não encontrado');
  if (item.isCreatorPrelist) {
    throw new HttpError(400, 'Itens da pré-lista não podem voltar para votação');
  }
  if (item.creatorStatus === 'PENDING') {
    throw new HttpError(409, 'Este item já está em votação');
  }

  await prisma.$transaction([
    prisma.eventItem.update({
      where: { id: item.id },
      data: { creatorStatus: 'PENDING', assignedToId: null },
    }),
    prisma.eventItemVote.deleteMany({ where: { itemId: item.id } }),
  ]);

  return getItemDTO(item.id, ctx);
}

/* ------------------------------- remoção ------------------------------- */

export async function deleteEventItem(
  groupId: string,
  userId: string,
  itemId: string,
): Promise<void> {
  const ctx = await loadGroupContext(groupId, userId);
  const item = await prisma.eventItem.findFirst({
    where: { id: itemId, groupId: ctx.groupId },
    include: ITEM_INCLUDE,
  });
  if (!item) throw new HttpError(404, 'Item não encontrado');

  const isOwner = ctx.ownerId === userId;
  if (!isOwner) {
    if (item.createdById !== userId) {
      throw new HttpError(403, 'Apenas o criador ou o autor da sugestão podem remover este item');
    }
    const dto = toItemDTO(item, ctx);
    if (dto.effectiveStatus !== 'PENDING') {
      throw new HttpError(
        403,
        'Sugestões só podem ser removidas pelo autor enquanto estiverem pendentes',
      );
    }
  }

  await prisma.eventItem.delete({ where: { id: item.id } });
}

/* ------------------------------- helpers ------------------------------- */

async function loadGroupContext(groupId: string, userId: string): Promise<GroupContext> {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: {
      id: true,
      ownerId: true,
      itemApprovalMode: true,
      status: true,
      confirmedSlot: true,
      members: { select: { userId: true } },
    },
  });
  if (!group) throw new HttpError(404, 'Grupo não encontrado');

  const memberIds = new Set(group.members.map((member) => member.userId));
  if (!memberIds.has(userId)) throw new HttpError(403, 'Você não é membro deste grupo');

  return {
    groupId: group.id,
    ownerId: group.ownerId,
    itemApprovalMode: group.itemApprovalMode,
    status: group.status,
    confirmedSlot: group.confirmedSlot,
    memberIds,
    userId,
  };
}

async function getItemDTO(itemId: string, ctx: GroupContext): Promise<EventItemDTO> {
  const item = await prisma.eventItem.findUnique({ where: { id: itemId }, include: ITEM_INCLUDE });
  if (!item || item.groupId !== ctx.groupId) throw new HttpError(404, 'Item não encontrado');
  return toItemDTO(item, ctx);
}

function computeRequiredVotes(activeMembersCount: number): number {
  return Math.floor(activeMembersCount / 2) + 1;
}

function computeEffectiveStatus(
  item: { isCreatorPrelist: boolean; creatorStatus: ItemEffectiveStatus },
  itemApprovalMode: ItemApprovalMode,
  validVotesCount: number,
  requiredVotes: number,
): ItemEffectiveStatus {
  if (item.isCreatorPrelist) return 'APPROVED';

  if (itemApprovalMode === 'CREATOR_ONLY') {
    return item.creatorStatus;
  }

  if (itemApprovalMode === 'CREATOR_OR_MAJORITY' && item.creatorStatus !== 'PENDING') {
    return item.creatorStatus;
  }

  // CREATOR_OR_MAJORITY sem decisão do criador ou MAJORITY_ONLY: decide por votos.
  return validVotesCount >= requiredVotes ? 'APPROVED' : 'PENDING';
}

function toItemDTO(item: EventItemWithRelations, ctx: GroupContext): EventItemDTO {
  const validVotesCount = item.votes.filter((vote) => ctx.memberIds.has(vote.userId)).length;
  const requiredVotes = computeRequiredVotes(ctx.memberIds.size);
  const effectiveStatus = computeEffectiveStatus(
    { isCreatorPrelist: item.isCreatorPrelist, creatorStatus: item.creatorStatus },
    ctx.itemApprovalMode,
    validVotesCount,
    requiredVotes,
  );

  return {
    id: item.id,
    groupId: item.groupId,
    name: item.name,
    quantity: item.quantity,
    createdAt: item.createdAt.toISOString(),
    createdById: item.createdById,
    createdBy: {
      id: item.createdBy.id,
      name: item.createdBy.name,
      avatarUrl: item.createdBy.avatarUrl,
    },
    isCreatorPrelist: item.isCreatorPrelist,
    creatorStatus: item.creatorStatus,
    assignedToId: item.assignedToId,
    assignedTo:
      item.assignedTo === null
        ? null
        : {
            id: item.assignedTo.id,
            name: item.assignedTo.name,
            avatarUrl: item.assignedTo.avatarUrl,
          },
    effectiveStatus,
    validVotesCount,
    requiredVotes,
    hasUserVoted: item.votes.some((vote) => vote.userId === ctx.userId),
  };
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
