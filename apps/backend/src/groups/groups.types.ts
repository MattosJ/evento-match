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
  mode: 'DAY' | 'DAY_TIME';
  matchRule: 'ALL' | 'MAJORITY';
  /** YYYY-MM-DD */
  startDate: string | null;
  endDate: string | null;
  slotStartHour: number;
  slotEndHour: number;
  status: 'OPEN' | 'CONFIRMED';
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
