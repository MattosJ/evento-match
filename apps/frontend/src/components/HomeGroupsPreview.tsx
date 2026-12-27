import { Link } from 'react-router-dom';
import { MATCH_STATUS_LABEL, matchStatusBadgeClass } from '../lib/groupSummary';
import type { MyGroup } from '../types';
import { HomeGroupsSkeleton } from './Skeleton';

export type HomeGroupsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; groups: MyGroup[]; pendingInvitesCount: number };

interface HomeGroupsPreviewProps {
  state: HomeGroupsState;
  onRetry: () => void;
}

/** Prévia compacta de "Meus Grupos" exibida na Home para usuários autenticados. */
export function HomeGroupsPreview({ state, onRetry }: HomeGroupsPreviewProps) {
  return (
    <section className="home-groups-section" aria-labelledby="home-groups-title">
      <div className="home-groups-head">
        <h2 id="home-groups-title">Meus Grupos</h2>
        <Link className="home-groups-all" to="/my-groups">
          Ver todos <span aria-hidden="true">→</span>
        </Link>
      </div>

      {state.status === 'loading' && <HomeGroupsSkeleton />}

      {state.status === 'error' && (
        <div className="card home-groups-empty">
          <p className="error">Não foi possível carregar seus grupos: {state.message}</p>
          <button type="button" className="ghost home-groups-retry" onClick={onRetry}>
            Tentar novamente
          </button>
        </div>
      )}

      {state.status === 'ready' && state.groups.length === 0 && (
        <div className="card home-groups-empty">
          <p>Você ainda não tem grupos. Crie um novo grupo abaixo ou entre com um código acima.</p>
          {state.pendingInvitesCount > 0 && (
            <p className="muted">
              Você tem {state.pendingInvitesCount}{' '}
              {state.pendingInvitesCount === 1 ? 'convite pendente' : 'convites pendentes'} em{' '}
              <Link className="link" to="/my-groups">
                Meus Grupos
              </Link>
              .
            </p>
          )}
        </div>
      )}

      {state.status === 'ready' && state.groups.length > 0 && (
        <div className="home-groups-list">
          {state.groups.slice(0, 3).map((group) => (
            <HomeGroupCard key={group.id} group={group} />
          ))}
        </div>
      )}
    </section>
  );
}

function HomeGroupCard({ group }: { group: MyGroup }) {
  const percent =
    group.membersCount === 0 ? 0 : Math.round((group.respondedCount / group.membersCount) * 100);

  return (
    <Link
      className={`card home-group-card is-${group.matchStatus}`}
      to={`/g/${group.code}`}
      aria-label={`Abrir grupo ${group.title}`}
    >
      <div className="home-group-card-head">
        <h3>{group.title}</h3>
        <span className={matchStatusBadgeClass(group.matchStatus)}>
          {MATCH_STATUS_LABEL[group.matchStatus]}
        </span>
      </div>

      <div className="home-group-tags">
        <span className={group.role === 'owner' ? 'badge badge-owner' : 'badge'}>
          {group.role === 'owner' ? 'Criador' : 'Membro'}
        </span>
        <span className="code-chip">{group.code}</span>
        <span className="home-group-open" aria-hidden="true">
          Abrir grupo →
        </span>
      </div>

      <div className="home-group-progress">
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
    </Link>
  );
}
