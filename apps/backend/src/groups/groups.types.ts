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
