import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreateGroupModal } from '../components/CreateGroupModal';
import { HomeGroupsPreview, type HomeGroupsState } from '../components/HomeGroupsPreview';
import { JoinGroupCard } from '../components/JoinGroupCard';
import { HomeActionsSkeleton } from '../components/Skeleton';
import { api } from '../lib/api';
import type { User } from '../types';

type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'logged'; user: User };

export function HomePage() {
  const navigate = useNavigate();
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });
  const [groupsState, setGroupsState] = useState<HomeGroupsState>({ status: 'loading' });
  const [groupsReloadToken, setGroupsReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function init(): Promise<void> {
      try {
        const user = await api.fetchMe();
        if (cancelled) return;
        if (user === null) {
          setAuth({ status: 'anonymous' });
          return;
        }
        setAuth({ status: 'logged', user });
        // Volta para o grupo cujo código o usuário digitou/abriu antes do login,
        // entrando nele automaticamente (operação idempotente).
        const pending = sessionStorage.getItem('pending_group_code');
        if (pending !== null) {
          sessionStorage.removeItem('pending_group_code');
          try {
            await api.joinGroup(pending);
          } catch {
            // Código inválido/grupo restrito sem convite: a página do grupo exibe erro/prévia.
          }
        }
        if (!cancelled && pending !== null) navigate(`/g/${pending}`);
      } catch {
        if (!cancelled) setAuth({ status: 'anonymous' });
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    if (auth.status !== 'logged') return undefined;
    let cancelled = false;
    setGroupsState({ status: 'loading' });

    api
      .fetchMyGroups()
      .then((data) => {
        if (cancelled) return;
        setGroupsState({
          status: 'ready',
          groups: data.groups,
          pendingInvitesCount: data.pendingInvites.length,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setGroupsState({
          status: 'error',
          message: error instanceof Error ? error.message : 'Erro inesperado',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [auth.status, groupsReloadToken]);

  const retryGroups = useCallback(() => {
    setGroupsReloadToken((current) => current + 1);
  }, []);

  const isLoggedIn = auth.status === 'logged';

  return (
    <main className="container home-container">
      <section className="home-hero">
        <h1>Planeje todo o seu evento em um lugar só.</h1>
        <p>
          Encontre a melhor data por maioria ou unanimidade, organize a lista do que cada um vai
          levar e dê o match perfeito no horário do seu grupo.
        </p>
      </section>

      <div className="home-actions">
        {auth.status === 'loading' ? (
          <HomeActionsSkeleton />
        ) : (
          <div className={`home-layout${isLoggedIn ? '' : ' is-anonymous'}`}>
            <div className="home-column home-column-side">
              <div className="home-slot home-slot-join">
                <JoinGroupCard isLoggedIn={isLoggedIn} />
              </div>
              <div className="home-slot home-slot-create">
                <CreateGroupSection isLoggedIn={isLoggedIn} />
              </div>
            </div>
            {isLoggedIn && (
              <div className="home-column home-column-main">
                <div className="home-slot home-slot-groups">
                  <HomeGroupsPreview state={groupsState} onRetry={retryGroups} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function CreateGroupSection({ isLoggedIn }: { isLoggedIn: boolean }) {
  const navigate = useNavigate();
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <section className="card create-card">
      <h2>Criar novo grupo</h2>
      <p className="muted small-hint">
        Defina modo e regra, compartilhe o código e acompanhe o match do pessoal.
      </p>
      <button
        className="button"
        onClick={() => {
          if (isLoggedIn) {
            setModalOpen(true);
          } else {
            window.location.href = '/api/auth/google';
          }
        }}
      >
        Criar novo grupo
      </button>

      {modalOpen && (
        <CreateGroupModal
          onClose={() => setModalOpen(false)}
          onCreated={(group) => navigate(`/g/${group.code}`)}
        />
      )}
    </section>
  );
}
