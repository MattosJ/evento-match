import type { ItemApprovalMode } from '../items/items.types';
import type { MatchResult } from '../match/compute-match';

export interface UserDTO {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface GroupDTO {
  id: string;
  code: string;
  title: string;
  description: string | null;
  mode: 'DAY' | 'DAY_TIME';
  matchRule: 'ALL' | 'MAJORITY';
  /** YYYY-MM-DD */
  startDate: string | null;
  endDate: string | null;
  slotStartHour: number;
  slotEndHour: number;
  status: 'OPEN' | 'CONFIRMED';
  /** Quando true, apenas o criador pode convidar pessoas por e-mail Google. */
  creatorOnlyInvite: boolean;
  /** Regra de aprovação das sugestões da lista colaborativa "O que levar". */
  itemApprovalMode: ItemApprovalMode;
  /** "YYYY-MM-DD" ou "YYYY-MM-DDTHH:mm" */
  confirmedSlot: string | null;
  owner: UserDTO;
  /** ISO 8601 */
  createdAt: string;
}

export interface GroupMemberDTO {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** ISO 8601 */
  joinedAt: string;
}

export interface AvailabilityDTO {
  userId: string;
  dateStr: string;
  hourSlot: string | null;
}

export interface GroupDetailsDTO {
  group: GroupDTO;
  members: GroupMemberDTO[];
  availabilities: AvailabilityDTO[];
  match: MatchResult;
}

export type GroupRole = 'owner' | 'member';
export type GroupMatchStatus = 'matched' | 'partial' | 'pending';

export interface GroupTopSlotDTO {
  dateStr: string;
  hourSlot: string | null;
  count: number;
  isMatch: boolean;
}

/** Resumo de um grupo em que o usuário autenticado é membro. */
export interface MyGroupDTO extends GroupDTO {
  /** Mesmo valor de `code` (código de convite). */
  inviteCode: string;
  role: GroupRole;
  membersCount: number;
  respondedCount: number;
  matchStatus: GroupMatchStatus;
  /** Melhor slot atual (ou o slot confirmado, quando o grupo está CONFIRMED). */
  topSlot: GroupTopSlotDTO | null;
  /** ISO 8601 */
  updatedAt: string;
}

/** Metadados públicos do grupo (sem criador, membros ou contagens). */
export interface GroupPreviewMetadataDTO {
  id: string;
  name: string;
  description: string | null;
  code: string;
  mode: 'DAY' | 'DAY_TIME';
  matchRule: 'ALL' | 'MAJORITY';
  status: 'OPEN' | 'CONFIRMED';
  creatorOnlyInvite: boolean;
}

export interface GroupPreviewSlotDTO {
  rank: number;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm no modo DAY_TIME; null no modo DAY */
  hourSlot: string | null;
}

/** Visão anonimizada para quem ainda não é membro do grupo. */
export interface GroupPreviewDTO {
  preview: true;
  group: GroupPreviewMetadataDTO;
  slots: GroupPreviewSlotDTO[];
  /**
   * Indica se o visitante atual pode entrar livremente no grupo.
   * Em grupos restritos, só é true para quem tem convite pendente para o e-mail da sessão.
   */
  canJoin: boolean;
}

export type GroupViewDTO = GroupDetailsDTO | GroupPreviewDTO;

export type GroupInviteStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED';

/** Convite por e-mail de um grupo restrito (visão do criador). */
export interface GroupInviteDTO {
  id: string;
  groupId: string;
  email: string;
  status: GroupInviteStatus;
  invitedById: string;
  /** ISO 8601 */
  createdAt: string;
  /** ISO 8601 */
  updatedAt: string;
}

/** Convite pendente do usuário autenticado, exibido em Meus Grupos. */
export interface PendingInviteDTO {
  inviteId: string;
  groupId: string;
  groupName: string;
  groupCode: string;
  mode: 'DAY' | 'DAY_TIME';
  matchRule: 'ALL' | 'MAJORITY';
  ownerName: string;
}

export interface MyGroupsResponseDTO {
  groups: MyGroupDTO[];
  pendingInvites: PendingInviteDTO[];
}
