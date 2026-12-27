import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreateGroupModal } from '../components/CreateGroupModal';
import { JoinGroupCard } from '../components/JoinGroupCard';
import { api } from '../lib/api';
import type { User } from '../types';

type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'logged'; user: User };

export function HomePage() {
  const navigate = useNavigate();
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });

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

  if (auth.status === 'loading') {
    return <p className="muted center">Carregando…</p>;
  }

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
        <JoinGroupCard isLoggedIn={isLoggedIn} />
        <CreateGroupSection isLoggedIn={isLoggedIn} />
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
