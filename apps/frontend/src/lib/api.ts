import type { Group, GroupDetails, GroupMode, GroupView, MatchRule, MyGroup, User } from '../types';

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

  /** Grupos em que o usuário logado é membro (dono ou convidado) + métricas. */
  async fetchMyGroups(): Promise<MyGroup[]> {
    const data = await request<{ groups: MyGroup[] }>('/api/groups/my');
    return data.groups;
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
