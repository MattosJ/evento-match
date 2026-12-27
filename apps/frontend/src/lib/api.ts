import type {
  EventItem,
  EventItemsData,
  EventItemStatus,
  Group,
  GroupDetails,
  GroupInvite,
  GroupMode,
  GroupView,
  ItemApprovalMode,
  MatchRule,
  MyGroupsData,
  User,
} from '../types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly issues: Array<{ path: string; message: string }> = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      issues?: ApiError['issues'];
    } | null;
    const issues = body !== null && Array.isArray(body.issues) ? body.issues : [];
    throw new ApiError(response.status, body?.error ?? `Erro ${response.status}`, issues);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export interface CreateGroupPayload {
  title: string;
  mode: GroupMode;
  matchRule: MatchRule;
  startDate: string | null;
  endDate: string | null;
  /** Apenas no modo DAY_TIME (fim exclusivo). */
  slotStartHour?: number;
  slotEndHour?: number;
  /** True = somente o criador convida por e-mail Google (padrão false). */
  creatorOnlyInvite: boolean;
  /** Regra de aprovação das sugestões da lista colaborativa. */
  itemApprovalMode: ItemApprovalMode;
}

export interface UpdateGroupPayload {
  title?: string;
  description?: string | null;
  itemApprovalMode?: ItemApprovalMode;
}

export interface CreateEventItemPayload {
  name: string;
  quantity?: string | null;
}

export interface SlotPayload {
  dateStr: string;
  hourSlot?: string | null;
}

export const api = {
  async fetchMe(): Promise<User | null> {
    try {
      const data = await request<{ user: User }>('/api/auth/me');
      return data.user;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },

  logout(): Promise<void> {
    return request<void>('/api/auth/logout', { method: 'POST' });
  },

  /** Navega para o início do fluxo OAuth (o backend redireciona ao Google). */
  loginWithGoogle(): void {
    window.location.href = '/api/auth/google';
  },

  createGroup(payload: CreateGroupPayload): Promise<{ group: Group }> {
    return request('/api/groups', { method: 'POST', body: JSON.stringify(payload) });
  },

  joinGroup(code: string): Promise<{ group: Group; joined: boolean }> {
    return request('/api/groups/join', { method: 'POST', body: JSON.stringify({ code }) });
  },

  /** Atualiza título/descrição do grupo (somente o criador). */
  updateGroup(groupId: string, payload: UpdateGroupPayload): Promise<{ group: Group }> {
    return request(`/api/groups/${encodeURIComponent(groupId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /** Exclui o grupo e os dados dependentes (somente o criador). */
  deleteGroup(groupId: string): Promise<void> {
    return request(`/api/groups/${encodeURIComponent(groupId)}`, { method: 'DELETE' });
  },

  /** Sai do grupo removendo as disponibilidades do usuário (não-criador). */
  leaveGroup(groupId: string): Promise<void> {
    return request(`/api/groups/${encodeURIComponent(groupId)}/leave`, { method: 'DELETE' });
  },

  /** Grupos em que o usuário logado é membro (criador ou convidado) + convites pendentes. */
  fetchMyGroups(): Promise<MyGroupsData> {
    return request('/api/groups/my');
  },

  /** Quantidade de convites pendentes do usuário (para a bolinha em Meus Grupos). */
  async fetchPendingInvitesCount(): Promise<number> {
    const data = await request<MyGroupsData>('/api/groups/my');
    return data.pendingInvites.length;
  },

  /** Convites por e-mail de um grupo restrito (somente o criador). */
  async fetchGroupInvites(groupId: string): Promise<GroupInvite[]> {
    const data = await request<{ invites: GroupInvite[] }>(
      `/api/groups/${encodeURIComponent(groupId)}/invites`,
    );
    return data.invites;
  },

  createGroupInvite(groupId: string, email: string): Promise<{ invite: GroupInvite }> {
    return request(`/api/groups/${encodeURIComponent(groupId)}/invites`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  deleteGroupInvite(groupId: string, inviteId: string): Promise<void> {
    return request(
      `/api/groups/${encodeURIComponent(groupId)}/invites/${encodeURIComponent(inviteId)}`,
      { method: 'DELETE' },
    );
  },

  acceptInvite(inviteId: string): Promise<{ invite: GroupInvite }> {
    return request(`/api/invites/${encodeURIComponent(inviteId)}/accept`, { method: 'POST' });
  },

  /** Lista colaborativa "O que levar" com status/contagem de votos calculados. */
  fetchGroupItems(groupId: string): Promise<EventItemsData> {
    return request(`/api/groups/${encodeURIComponent(groupId)}/items`);
  },

  createGroupItem(groupId: string, payload: CreateEventItemPayload): Promise<{ item: EventItem }> {
    return request(`/api/groups/${encodeURIComponent(groupId)}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleGroupItemVote(groupId: string, itemId: string): Promise<{ item: EventItem }> {
    return request(
      `/api/groups/${encodeURIComponent(groupId)}/items/${encodeURIComponent(itemId)}/vote`,
      { method: 'POST' },
    );
  },

  decideGroupItem(
    groupId: string,
    itemId: string,
    decision: Extract<EventItemStatus, 'APPROVED' | 'REJECTED'>,
  ): Promise<{ item: EventItem }> {
    return request(
      `/api/groups/${encodeURIComponent(groupId)}/items/${encodeURIComponent(itemId)}/decision`,
      { method: 'PATCH', body: JSON.stringify({ decision }) },
    );
  },

  toggleGroupItemAssignment(groupId: string, itemId: string): Promise<{ item: EventItem }> {
    return request(
      `/api/groups/${encodeURIComponent(groupId)}/items/${encodeURIComponent(itemId)}/assign`,
      { method: 'PATCH' },
    );
  },

  /** Coloca um item da lista oficial de volta para votação (somente o criador). */
  reopenGroupItemVote(groupId: string, itemId: string): Promise<{ item: EventItem }> {
    return request(
      `/api/groups/${encodeURIComponent(groupId)}/items/${encodeURIComponent(itemId)}/reopen-vote`,
      { method: 'PATCH' },
    );
  },

  deleteGroupItem(groupId: string, itemId: string): Promise<void> {
    return request(
      `/api/groups/${encodeURIComponent(groupId)}/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' },
    );
  },

  declineInvite(inviteId: string): Promise<{ invite: GroupInvite }> {
    return request(`/api/invites/${encodeURIComponent(inviteId)}/decline`, { method: 'POST' });
  },

  /**
   * Visão do grupo: detalhes completos para membros autenticados ou
   * prévia anonimizada (sem membros/contagens) para visitantes e não-membros.
   */
  fetchGroup(code: string): Promise<GroupView> {
    return request(`/api/groups/${encodeURIComponent(code)}`);
  },

  saveAvailability(code: string, slots: SlotPayload[]): Promise<GroupDetails> {
    return request(`/api/groups/${encodeURIComponent(code)}/availability`, {
      method: 'PUT',
      body: JSON.stringify({ slots }),
    });
  },

  confirmSlot(code: string, slot: SlotPayload): Promise<{ group: Group }> {
    return request(`/api/groups/${encodeURIComponent(code)}/confirm`, {
      method: 'POST',
      body: JSON.stringify(slot),
    });
  },
};
