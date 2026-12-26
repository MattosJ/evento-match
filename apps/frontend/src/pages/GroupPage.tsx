import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AvailabilityEditor } from '../components/AvailabilityEditor';
import { MatchList } from '../components/MatchList';
import { api } from '../lib/api';
import { formatConfirmedSlot } from '../lib/format';
import {
  copyToClipboard,
  groupLink,
  inviteMessage,
  resultMessage,
  whatsappUrl,
} from '../lib/share';
import type { GroupDetails, MatchSlot } from '../types';

export function GroupPage() {
  const { code = '' } = useParams();
  const [details, setDetails] = useState<GroupDetails | null>(null);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [groupDetails, user] = await Promise.all([api.fetchGroup(code), api.fetchMe()]);
      setDetails(groupDetails);
      setMe(user);
      setError(null);
    } catch (err) {
      setDetails(null);
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    }
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error !== null) {
    return (
      <main className="container center">
        <p className="error">{error}</p>
        <a className="button" href="/">
          Voltar ao início
        </a>
      </main>
    );
  }

  if (details === null) {
    return <p className="muted center">Carregando…</p>;
  }

  if (me === null) {
    return (
      <main className="container center">
        <p>Faça login para ver este grupo.</p>
        <a className="button" href="/api/auth/google">
          Entrar com Google
        </a>
      </main>
    );
  }

  const { group, members } = details;
  const isMember = members.some((member) => member.userId === me.id);
  const isOwner = group.owner.id === me.id;
  const respondedIds = new Set(details.availabilities.map((a) => a.userId));
  const confirmed = group.status === 'CONFIRMED';

  async function handleCopy(): Promise<void> {
    const ok = await copyToClipboard(groupLink(group));
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleConfirm(slot: MatchSlot): Promise<void> {
    setConfirmingKey(`${slot.dateStr}T${slot.hourSlot ?? ''}`);
    try {
      await api.confirmSlot(group.code, { dateStr: slot.dateStr, hourSlot: slot.hourSlot });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setConfirmingKey(null);
    }
  }

  return (
    <main className="container">
      <header className="page-header">
        <div>
          <h1>{group.title}</h1>
          <p className="muted group-meta">
            <span className="code-chip">{group.code}</span> ·{' '}
            {group.mode === 'DAY' ? 'só dias' : 'dia e horário'} ·{' '}
            {group.matchRule === 'ALL' ? 'exige todos' : 'maioria > 50%'} ·{' '}
            <span className={confirmed ? 'badge badge-ok' : 'badge'}>
              {confirmed ? 'Confirmado' : 'Aberto'}
            </span>
          </p>
        </div>
        <div className="header-right">
          <Link className="nav-pill" to="/my-groups">
            Meus Grupos
          </Link>
          <a className="link" href="/">
            ← Início
          </a>
        </div>
      </header>

      {confirmed && (
        <section className="card confirmed-card">
          <div>
            <h2>✅ Data confirmada</h2>
            <p className="confirmed-when">{formatConfirmedSlot(group.confirmedSlot ?? '')}</p>
          </div>
          <a
            className="button wa"
            href={whatsappUrl(resultMessage(group))}
            target="_blank"
            rel="noreferrer"
          >
            Enviar resultado no WhatsApp
          </a>
        </section>
      )}

      {!confirmed && (
        <section className="card">
          <h2>Convidar</h2>
          <p className="muted small-hint">
            Compartilhe o link ou o código <strong>{group.code}</strong> com o pessoal.
          </p>
          <div className="row-actions">
            <a
              className="button wa"
              href={whatsappUrl(inviteMessage(group))}
              target="_blank"
              rel="noreferrer"
            >
              Enviar convite no WhatsApp
            </a>
            <button className="ghost" onClick={() => void handleCopy()}>
              {copied ? 'Link copiado ✓' : 'Copiar link'}
            </button>
          </div>
        </section>
      )}

      {!isMember && (
        <section className="card">
          <h2>Você ainda não faz parte deste grupo</h2>
          <button
            className="button"
            onClick={() => {
              api
                .joinGroup(group.code)
                .then(() => load())
                .catch((err) => setError(err instanceof Error ? err.message : 'Erro inesperado'));
            }}
          >
            Entrar no grupo
          </button>
        </section>
      )}

      {isMember && !confirmed && (
        <AvailabilityEditor details={details} meId={me.id} onSaved={setDetails} />
      )}

      <section className="card">
        <h2>Membros ({members.length})</h2>
        <ul className="member-list">
          {members.map((member) => (
            <li key={member.userId}>
              {member.avatarUrl ? (
                <img src={member.avatarUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="avatar-fallback">{member.name.charAt(0).toUpperCase()}</span>
              )}
              <span className="member-name">
                {member.name}
                {member.userId === me.id ? ' (você)' : ''}
                {member.userId === group.owner.id ? ' · dono' : ''}
              </span>
              <span
                className={
                  respondedIds.has(member.userId) ? 'resp resp-ok' : 'resp resp-wait'
                }
              >
                {respondedIds.has(member.userId) ? '✓ respondeu' : 'aguardando'}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <MatchList
        details={details}
        isOwner={isOwner}
        onConfirm={handleConfirm}
        confirmingKey={confirmingKey}
      />
    </main>
  );
}
