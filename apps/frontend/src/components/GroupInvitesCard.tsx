import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { GroupInvite, GroupInviteStatus } from '../types';
import { GroupInvitesSkeleton } from './Skeleton';

const STATUS_LABEL: Record<GroupInviteStatus, string> = {
  PENDING: 'Pendente',
  ACCEPTED: 'Aceito',
  DECLINED: 'Recusado',
};

const STATUS_CLASS: Record<GroupInviteStatus, string> = {
  PENDING: 'badge badge-partial',
  ACCEPTED: 'badge badge-ok',
  DECLINED: 'badge badge-declined',
};

interface GroupInvitesCardProps {
  groupId: string;
}

/** Card "Convidar" de um grupo restrito, exibido somente para o criador. */
export function GroupInvitesCard({ groupId }: GroupInvitesCardProps) {
  const [invites, setInvites] = useState<GroupInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setInvites(await api.fetchGroupInvites(groupId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleInvite(event: FormEvent): Promise<void> {
    event.preventDefault();
    const clean = email.trim();
    if (clean.length === 0) return;

    setBusy(true);
    setError(null);
    try {
      const { invite } = await api.createGroupInvite(groupId, clean);
      setInvites((current) => [invite, ...current.filter((item) => item.id !== invite.id)]);
      setEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(inviteId: string): Promise<void> {
    setRemovingId(inviteId);
    setError(null);
    try {
      await api.deleteGroupInvite(groupId, inviteId);
      setInvites((current) => current.filter((item) => item.id !== inviteId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section className="card">
      <h2>Convidar</h2>
      <p className="muted small-hint">
        Este grupo é restrito: convide as pessoas pelo e-mail Google delas. Somente você, criador,
        pode enviar convites.
      </p>

      <form className="form" onSubmit={handleInvite}>
        <div className="row join-row">
          <label className="grow">
            E-mail Google do convidado
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="pessoa@gmail.com"
              autoComplete="off"
              required
            />
          </label>
          <button
            type="submit"
            className="button"
            disabled={busy || email.trim().length === 0}
          >
            {busy ? 'Convidando…' : 'Convidar'}
          </button>
        </div>
      </form>

      {error !== null && <p className="error invite-error">{error}</p>}

      <div className="invite-list-block">
        <h3>Convidados</h3>
        {loading ? (
          <GroupInvitesSkeleton />
        ) : invites.length === 0 ? (
          <p className="muted small-hint">Nenhum convite enviado ainda.</p>
        ) : (
          <ul className="invite-list">
            {invites.map((invite) => (
              <li key={invite.id}>
                <span className="invite-email">{invite.email}</span>
                <span className={STATUS_CLASS[invite.status]}>
                  {STATUS_LABEL[invite.status]}
                </span>
                {invite.status === 'PENDING' && (
                  <button
                    type="button"
                    className="ghost small-ghost danger"
                    disabled={removingId === invite.id}
                    onClick={() => void handleRemove(invite.id)}
                  >
                    {removingId === invite.id ? 'Removendo…' : 'Remover'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
