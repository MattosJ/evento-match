import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CreateGroupModal } from '../components/CreateGroupModal';
import { JoinGroupCard } from '../components/JoinGroupCard';
import { ApiError, api } from '../lib/api';
import { weekdayShort } from '../lib/calendar';
import { formatConfirmedSlot, formatDate } from '../lib/format';
import { copyToClipboard, inviteMessage, resultMessage, whatsappUrl } from '../lib/share';
import type { GroupMatchStatus, MyGroup } from '../types';

type PageState =
  | { status: 'loading' }
  | { status: 'unauthorized' }
  | { status: 'error'; message: string }
  | { status: 'ready'; groups: MyGroup[] };

const MATCH_STATUS_LABEL: Record<GroupMatchStatus, string> = {
  matched: 'Confirmado',
  partial: 'Parcial',
  pending: 'Aguardando',
};

export function MyGroupsPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<PageState>({ status: 'loading' });
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const groups = await api.fetchMyGroups();
      setState({ status: 'ready', groups });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setState({ status: 'unauthorized' });
        return;
      }
      setState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Erro inesperado',
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCopyWhatsApp(group: MyGroup): Promise<void> {
    setCopyError(null);
    const message =
      group.status === 'CONFIRMED' ? resultMessage(group) : inviteMessage(group);
    const ok = await copyToClipboard(whatsappUrl(message));
    if (!ok) {
      setCopyError('Não foi possível copiar o link do WhatsApp.');
      return;
    }
    setCopiedId(group.id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === group.id ? null : current));
    }, 2000);
  }

  return (
    <main className="container">
      <header className="page-header">
        <div>
          <h1>Meus Grupos</h1>
          <p className="muted group-meta">Acompanhe respostas e o match dos seus eventos.</p>
        </div>
        <div className="header-right">
          {state.status === 'ready' && (
            <button className="button small" onClick={() => setModalOpen(true)}>
              + Novo grupo
            </button>
          )}
          <Link className="link" to="/">
            ← Início
          </Link>
        </div>
      </header>

      {state.status === 'loading' && <p className="state-block">Carregando…</p>}

      {state.status === 'unauthorized' && (
        <section className="card state-block">
          <p>Faça login para ver os seus grupos.</p>
          <a className="button" href="/api/auth/google">
            Entrar com Google
          </a>
        </section>
      )}

      {state.status === 'error' && (
        <section className="card">
          <p className="error">{state.message}</p>
          <div className="row-actions">
            <button className="button" onClick={() => void load()}>
              Tentar novamente
            </button>
          </div>
        </section>
      )}

      {state.status === 'ready' && state.groups.length === 0 && (
        <>
          <section className="card empty-state">
            <h2>Você ainda não tem grupos</h2>
            <p className="muted">
              Crie um novo evento para começar ou entre em um grupo existente usando o código de
              convite.
            </p>
            <button className="button" onClick={() => setModalOpen(true)}>
              Criar novo evento
            </button>
          </section>
          <JoinGroupCard isLoggedIn />
        </>
      )}

      {state.status === 'ready' && state.groups.length > 0 && (
        <section className="group-list">
          {copyError !== null && <p className="error">{copyError}</p>}
          {state.groups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              copied={copiedId === group.id}
              onCopy={() => void handleCopyWhatsApp(group)}
            />
          ))}
        </section>
      )}

      {modalOpen && (
        <CreateGroupModal
          onClose={() => setModalOpen(false)}
          onCreated={(group) => navigate(`/g/${group.code}`)}
        />
      )}
    </main>
  );
}

interface GroupCardProps {
  group: MyGroup;
  copied: boolean;
  onCopy: () => void;
}

function GroupCard({ group, copied, onCopy }: GroupCardProps) {
  const percent =
    group.membersCount === 0 ? 0 : Math.round((group.respondedCount / group.membersCount) * 100);
  const statusClass =
    group.matchStatus === 'matched'
      ? 'badge badge-ok'
      : group.matchStatus === 'partial'
        ? 'badge badge-partial'
        : 'badge';

  return (
    <article className={`card group-card is-${group.matchStatus}`}>
      <div className="card-head group-card-head">
        <div>
          <h2>{group.title}</h2>
          <div className="group-card-tags">
            <span className={group.role === 'owner' ? 'badge badge-owner' : 'badge'}>
              {group.role === 'owner' ? 'Criador' : 'Membro'}
            </span>
            <span className="code-chip">{group.code}</span>
          </div>
        </div>
        <span className={statusClass}>{MATCH_STATUS_LABEL[group.matchStatus]}</span>
      </div>

      <div className="progress-block">
        <div className="progress-label">
          <span>
            {group.respondedCount}/{group.membersCount} responderam
          </span>
          <span className="muted">{percent}%</span>
        </div>
        <div className="match-bar">
          <span style={{ width: `${percent}%` }} />
        </div>
      </div>

      <p className="group-card-slot">{describeTopSlot(group)}</p>

      <div className="row-actions">
        <Link className="button" to={`/g/${group.code}`}>
          Abrir grupo
        </Link>
        <button type="button" className="ghost" onClick={onCopy}>
          {copied ? 'Link copiado ✓' : 'Copiar link WhatsApp'}
        </button>
      </div>
    </article>
  );
}

function describeTopSlot(group: MyGroup): string {
  if (group.status === 'CONFIRMED' && group.confirmedSlot !== null) {
    return `Data confirmada: ${formatConfirmedSlot(group.confirmedSlot)}`;
  }
  if (group.topSlot === null) {
    return 'Nenhuma disponibilidade marcada ainda.';
  }
  const { dateStr, hourSlot, count, isMatch } = group.topSlot;
  const hour = hourSlot !== null ? ` às ${hourSlot}` : '';
  const when = `${weekdayShort(dateStr)}, ${formatDate(dateStr)}${hour}`;
  const kind = isMatch ? 'Melhor opção' : 'Melhor parcial';
  return `${kind}: ${when} · ${count}/${group.membersCount} podem`;
}
