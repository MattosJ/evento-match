export type GroupMode = 'DAY' | 'DAY_TIME';
export type MatchRule = 'ALL' | 'MAJORITY';
export type GroupStatus = 'OPEN' | 'CONFIRMED';
export type ItemApprovalMode = 'CREATOR_ONLY' | 'CREATOR_OR_MAJORITY' | 'MAJORITY_ONLY';
export type EventItemStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

export interface Group {
  id: string;
  code: string;
  title: string;
  description: string | null;
  mode: GroupMode;
  matchRule: MatchRule;
  /** YYYY-MM-DD */
  startDate: string | null;
  endDate: string | null;
  slotStartHour: number;
  slotEndHour: number;
  status: GroupStatus;
  /** Quando true, apenas o criador pode convidar pessoas por e-mail Google. */
  creatorOnlyInvite: boolean;
  /** Regra de aprovação das sugestões da lista colaborativa "O que levar". */
  itemApprovalMode: ItemApprovalMode;
  /** "YYYY-MM-DD" ou "YYYY-MM-DDTHH:mm" */
  confirmedSlot: string | null;
  owner: { id: string; name: string; avatarUrl: string | null };
  createdAt: string;
}

export interface GroupMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
  joinedAt: string;
}

export interface Availability {
  userId: string;
  dateStr: string;
  hourSlot: string | null;
}

export interface MatchSlot {
  dateStr: string;
  hourSlot: string | null;
  count: number;
  matchedUserIds: string[];
  missingUsers: Array<{ id: string; name: string }>;
  isMatch: boolean;
}

export interface MatchResult {
  totalMembers: number;
  slots: MatchSlot[];
}

export interface GroupDetails {
  group: Group;
  members: GroupMember[];
  availabilities: Availability[];
  match: MatchResult;
}

export interface GroupPreviewMetadata {
  id: string;
  name: string;
  description: string | null;
  code: string;
  mode: GroupMode;
  matchRule: MatchRule;
  status: GroupStatus;
  creatorOnlyInvite: boolean;
}

export interface GroupPreviewSlot {
  rank: number;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm no modo DAY_TIME; null no modo DAY */
  hourSlot: string | null;
}

/** Prévia anonimizada retornada para quem ainda não é membro do grupo. */
export interface GroupPreview {
  preview: true;
  group: GroupPreviewMetadata;
  slots: GroupPreviewSlot[];
  /** False em grupo restrito quando o visitante não tem convite pendente. */
  canJoin: boolean;
}

export type GroupView = GroupDetails | GroupPreview;

export type GroupInviteStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED';

export interface GroupInvite {
  id: string;
  groupId: string;
  email: string;
  status: GroupInviteStatus;
  invitedById: string;
  createdAt: string;
  updatedAt: string;
}

export interface PendingInvite {
  inviteId: string;
  groupId: string;
  groupName: string;
  groupCode: string;
  mode: GroupMode;
  matchRule: MatchRule;
  ownerName: string;
}

export interface MyGroupsData {
  groups: MyGroup[];
  pendingInvites: PendingInvite[];
}

export type GroupRole = 'owner' | 'member';
export type GroupMatchStatus = 'matched' | 'partial' | 'pending';

export interface GroupTopSlot {
  dateStr: string;
  hourSlot: string | null;
  count: number;
  isMatch: boolean;
}

/** Resumo retornado por GET /api/groups/my. */
export interface MyGroup extends Group {
  inviteCode: string;
  role: GroupRole;
  membersCount: number;
  respondedCount: number;
  matchStatus: GroupMatchStatus;
  topSlot: GroupTopSlot | null;
  updatedAt: string;
}

export interface EventItemUser {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** Item da lista colaborativa "O que levar". */
export interface EventItem {
  id: string;
  groupId: string;
  name: string;
  quantity: string | null;
  createdAt: string;
  createdById: string;
  createdBy: EventItemUser;
  isCreatorPrelist: boolean;
  creatorStatus: EventItemStatus;
  assignedToId: string | null;
  assignedTo: EventItemUser | null;
  effectiveStatus: EventItemStatus;
  validVotesCount: number;
  requiredVotes: number;
  hasUserVoted: boolean;
}

export interface EventItemsData {
  itemApprovalMode: ItemApprovalMode;
  items: EventItem[];
}
