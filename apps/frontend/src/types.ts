export type GroupMode = 'DAY' | 'DAY_TIME';
export type MatchRule = 'ALL' | 'MAJORITY';
export type GroupStatus = 'OPEN' | 'CONFIRMED';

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
  mode: GroupMode;
  matchRule: MatchRule;
  /** YYYY-MM-DD */
  startDate: string | null;
  endDate: string | null;
  slotStartHour: number;
  slotEndHour: number;
  status: GroupStatus;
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
  code: string;
  mode: GroupMode;
  matchRule: MatchRule;
  status: GroupStatus;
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
}

export type GroupView = GroupDetails | GroupPreview;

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
