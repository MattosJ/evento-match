export type ItemApprovalMode = 'CREATOR_ONLY' | 'CREATOR_OR_MAJORITY' | 'MAJORITY_ONLY';

export type ItemEffectiveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ItemUserDTO {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** Item da lista colaborativa "O que levar" com status calculado dinamicamente. */
export interface EventItemDTO {
  id: string;
  groupId: string;
  name: string;
  quantity: string | null;
  /** ISO 8601 */
  createdAt: string;
  createdById: string;
  createdBy: ItemUserDTO;
  isCreatorPrelist: boolean;
  creatorStatus: ItemEffectiveStatus;
  assignedToId: string | null;
  assignedTo: ItemUserDTO | null;
  effectiveStatus: ItemEffectiveStatus;
  validVotesCount: number;
  requiredVotes: number;
  hasUserVoted: boolean;
}

export interface EventItemsResponseDTO {
  itemApprovalMode: ItemApprovalMode;
  items: EventItemDTO[];
}
