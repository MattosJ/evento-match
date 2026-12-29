import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AvailabilityEditor } from '../components/AvailabilityEditor';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EditGroupModal } from '../components/EditGroupModal';
import { GroupInvitesCard } from '../components/GroupInvitesCard';
import { GroupItemsCard } from '../components/GroupItemsCard';
import { MatchList } from '../components/MatchList';
import { GroupPageSkeleton } from '../components/Skeleton';
import { api } from '../lib/api';
import { weekdayShort } from '../lib/calendar';
import { formatConfirmedSlot, formatDate } from '../lib/format';
import {
  copyToClipboard,
  groupLink,
  inviteMessage,
  resultMessage,
  whatsappUrl,
} from '../lib/share';
import type {
  EventItem,
  Group,
  GroupDetails,
  GroupMode,
  GroupPreview,
  GroupView,
  MatchRule,
  MatchSlot,
} from '../types';

type Me = { id: string; name: string };

export function GroupPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [view, setView] = useState<GroupView | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [shareItems, setShareItems] = useState<EventItem[]>([]);

  const load = useCallback(async () => {
    try {
      const [groupView, user] = await Promise.all([api.fetchGroup(code), api.fetchMe()]);
      setView(groupView);
      setMe(user);
      setError(null);
    } catch (err) {
      setView(null);
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    }
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmedGroupId =
    view !== null &&
    !('preview' in view) &&
    (view.group.status === 'CONFIRMED' || view.group.confirmedSlot !== null)
      ? view.group.id
      : null;

  // Busca a lista oficial para incluir itens e responsáveis na mensagem do WhatsApp.
  useEffect(() => {
    if (confirmedGroupId === null) {
      setShareItems([]);
      return;
    }
    let cancelled = false;
    api
      .fetchGroupItems(confirmedGroupId)
      .then((data) => {
        if (!cancelled) setShareItems(data.items);
      })
      .catch(() => {
        if (!cancelled) setShareItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [confirmedGroupId]);

  async function handleJoin(): Promise<void> {
    // Sem sessão: guarda o código e volta para este grupo após o login Google.
    if (me === null) {
      sessionStorage.setItem('pending_group_code', code);
      window.location.href = '/api/auth/google';
      return;
    }

    setJoining(true);
    setJoinError(null);
    try {
      await api.joinGroup(code);
      await load();
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setJoining(false);
    }
  }

  if (error !== null) {
    return (
      <main className="container center">
        <p className="error">{error}</p>
        <Link className="button" to="/">
          Voltar ao início
        </Link>
      </main>
    );
  }

  if (view === null) {
    return <GroupPageSkeleton />;
  }

  if ('preview' in view) {
    return (
      <GroupPreviewView
        preview={view}
        loggedIn={me !== null}
        joining={joining}
        joinError={joinError}
        onJoin={() => void handleJoin()}
      />
    );
  }

  const details: GroupDetails = view;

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
  const confirmed = group.status === 'CONFIRMED' || group.confirmedSlot !== null;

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

  function handleGroupUpdated(updated: Group): void {
    setView((current) => {
      if (current === null || 'preview' in current) return current;
      return { ...current, group: updated };
    });
    setEditOpen(false);
  }

  return (
    <main className="container">
      <GroupHeader
        title={group.title}
        description={group.description}
        code={group.code}
        mode={group.mode}
        matchRule={group.matchRule}
        confirmed={confirmed}
        creatorOnlyInvite={group.creatorOnlyInvite}
      />

      {isMember && (
        <div className="group-actions">
          {isOwner ? (
            <>
              <button type="button" className="ghost" onClick={() => setEditOpen(true)}>
                Editar grupo
              </button>
              <button type="button" className="ghost danger" onClick={() => setDeleteOpen(true)}>
                Excluir grupo
              </button>
            </>
          ) : (
            <button type="button" className="ghost danger" onClick={() => setLeaveOpen(true)}>
              Sair do grupo
            </button>
          )}
        </div>
      )}

      {confirmed && (
        <section className="card confirmed-card">
          <div>
            <h2>✅ Data confirmada</h2>
            <p className="confirmed-when">{formatConfirmedSlot(group.confirmedSlot ?? '')}</p>
          </div>
          <a
            className="button wa"
            href={whatsappUrl(resultMessage(group, shareItems))}
            target="_blank"
            rel="noreferrer"
          >
            Enviar resultado no WhatsApp
          </a>
        </section>
      )}

      <div className="group-layout">
        <div className="group-column group-column-main">
          {!isMember && (
            <div className="group-slot group-slot-join">
              <section className="card">
                <h2>Você ainda não faz parte deste grupo</h2>
                <button
                  className="button"
                  onClick={() => {
                    api
                      .joinGroup(group.code)
                      .then(() => load())
                      .catch((err) =>
                        setError(err instanceof Error ? err.message : 'Erro inesperado'),
                      );
                  }}
                >
                  Entrar no grupo
                </button>
              </section>
            </div>
          )}

          {isMember && !confirmed && (
            <div className="group-slot group-slot-availability">
              <AvailabilityEditor
                details={details}
                meId={me.id}
                onSaved={(updated) => setView(updated)}
              />
            </div>
          )}

          {isMember && (
            <div className="group-slot group-slot-items">
              <GroupItemsCard
                groupId={group.id}
                meId={me.id}
                isOwner={isOwner}
                itemApprovalMode={group.itemApprovalMode}
                membersCount={members.length}
                confirmed={confirmed}
              />
            </div>
          )}
        </div>

        <div className="group-column group-column-side">
          {!confirmed && group.creatorOnlyInvite && isOwner && (
            <div className="group-slot group-slot-invite">
              <GroupInvitesCard groupId={group.id} />
            </div>
          )}

          {!confirmed && !group.creatorOnlyInvite && (
            <div className="group-slot group-slot-invite">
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
            </div>
          )}

          <div className="group-slot group-slot-ranking">
            <MatchList
              details={details}
              isOwner={isOwner}
              onConfirm={handleConfirm}
              confirmingKey={confirmingKey}
            />
          </div>

          <div className="group-slot group-slot-members">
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
                      {member.userId === group.owner.id ? ' · criador' : ''}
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
          </div>
        </div>
      </div>

      {editOpen && (
        <EditGroupModal
          group={group}
          onClose={() => setEditOpen(false)}
          onSaved={handleGroupUpdated}
        />
      )}

      {deleteOpen && (
        <ConfirmDialog
          title="Excluir grupo"
          confirmLabel="Excluir grupo"
          busyLabel="Excluindo…"
          onClose={() => setDeleteOpen(false)}
          onConfirm={async () => {
            await api.deleteGroup(group.id);
            navigate('/my-groups');
          }}
        >
          <p>
            Tem certeza que deseja excluir <strong>{group.title}</strong>? Todos os membros,
            disponibilidades e convites serão removidos permanentemente. Esta ação não pode ser
            desfeita.
          </p>
        </ConfirmDialog>
      )}

      {leaveOpen && (
        <ConfirmDialog
          title="Sair do grupo"
          confirmLabel="Sair do grupo"
          busyLabel="Saindo…"
          onClose={() => setLeaveOpen(false)}
          onConfirm={async () => {
            await api.leaveGroup(group.id);
            navigate('/my-groups');
          }}
        >
          <p>
            Tem certeza que deseja sair de <strong>{group.title}</strong>? As datas que você marcou
            serão removidas.
          </p>
        </ConfirmDialog>
      )}
    </main>
  );
}

interface GroupHeaderProps {
  title: string;
  description: string | null;
  code: string;
  mode: GroupMode;
  matchRule: MatchRule;
  confirmed: boolean;
  creatorOnlyInvite: boolean;
}

function GroupHeader({
  title,
  description,
  code,
  mode,
  matchRule,
  confirmed,
  creatorOnlyInvite,
}: GroupHeaderProps) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {description !== null && description.length > 0 && (
          <p className="group-description">{description}</p>
        )}
        <p className="muted group-meta">
          <span className="code-chip">{code}</span> ·{' '}
          {mode === 'DAY' ? 'só dias' : 'dia e horário'} ·{' '}
          {matchRule === 'ALL' ? 'exige todos' : 'maioria > 50%'} ·{' '}
          {creatorOnlyInvite && (
            <>
              <span className="badge badge-restricted">só criador convida</span> ·{' '}
            </>
          )}
          <span className={confirmed ? 'badge badge-ok' : 'badge'}>
            {confirmed ? 'Confirmado' : 'Aberto'}
          </span>
        </p>
      </div>
      <div className="header-right">
        <Link className="link" to="/">
          ← Início
        </Link>
      </div>
    </header>
  );
}

interface GroupPreviewViewProps {
  preview: GroupPreview;
  loggedIn: boolean;
  joining: boolean;
  joinError: string | null;
  onJoin: () => void;
}

function GroupPreviewView({
  preview,
  loggedIn,
  joining,
  joinError,
  onJoin,
}: GroupPreviewViewProps) {
  const { group, slots, canJoin } = preview;

  return (
    <main className="container">
      <GroupHeader
        title={group.name}
        description={group.description}
        code={group.code}
        mode={group.mode}
        matchRule={group.matchRule}
        confirmed={group.status === 'CONFIRMED'}
        creatorOnlyInvite={group.creatorOnlyInvite}
      />

      {canJoin ? (
        <section className="card">
          <h2>Você foi convidado para este grupo</h2>
          <p className="muted small-hint">
            Entre no grupo para ver os membros, marcar sua disponibilidade e participar da escolha
            da melhor data.
          </p>
          <div className="row-actions">
            <button type="button" className="button" disabled={joining} onClick={onJoin}>
              {joining ? 'Entrando…' : 'Entrar no grupo'}
            </button>
          </div>
          {!loggedIn && (
            <p className="muted small-hint join-hint">
              Você entrará com sua conta do Google.
            </p>
          )}
          {joinError !== null && <p className="error join-error">{joinError}</p>}
        </section>
      ) : (
        <section className="card restricted-card">
          <h2>Grupo restrito por convite do criador</h2>
          <p className="muted small-hint">
            Este grupo é restrito a convidados autorizados pelo criador. Peça ao criador para
            enviar um convite ao seu e-mail Google.
          </p>
          <p className="muted small-hint">
            {loggedIn
              ? 'Se você já recebeu um convite, aceite-o em Meus Grupos.'
              : 'Se você já recebeu um convite, entre com sua conta Google e aceite-o em Meus Grupos.'}
          </p>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>Ranking de horários</h2>
        </div>
        {slots.length === 0 ? (
          <p className="muted">
            Nenhuma data sugerida ainda. Entre no grupo para marcar sua disponibilidade.
          </p>
        ) : (
          <ol className="match-list">
            {slots.map((slot) => (
              <li
                key={`${slot.date}T${slot.hourSlot ?? ''}`}
                className="match-item preview-match-item"
              >
                <span className="match-rank">#{slot.rank}</span>
                <div className="match-main">
                  <div className="match-when">
                    <strong>
                      {weekdayShort(slot.date)}, {formatDate(slot.date)}
                      {slot.hourSlot !== null ? ` · ${slot.hourSlot}` : ''}
                    </strong>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
