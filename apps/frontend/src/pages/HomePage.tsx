import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
            // Código inválido/grupo inexistente: a página do grupo exibe o erro/prévia.
          }
          if (!cancelled) navigate(`/g/${pending}`);
        }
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
    <main className="container">
      <header className="page-header">
        <h1>Eventos Match</h1>
        {isLoggedIn && (
          <div className="header-right">
            <Link className="nav-pill" to="/my-groups">
              Meus Grupos
            </Link>
            <LoggedUser user={auth.user} />
          </div>
        )}
      </header>

      {!isLoggedIn && (
        <section className="card hero">
          <p>Encontre a melhor data (e horário) para o seu grupo.</p>
          <a className="button" href="/api/auth/google">
            Entrar com Google
          </a>
        </section>
      )}

      <JoinGroupCard isLoggedIn={isLoggedIn} />

      <CreateGroupSection isLoggedIn={isLoggedIn} />
    </main>
  );
}

function LoggedUser({ user }: { user: User }) {
  return (
    <div className="user">
      {user.avatarUrl && <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />}
      <span>{user.name}</span>
      <button
        className="link"
        onClick={() => {
          api
            .logout()
            .catch(() => undefined)
            .finally(() => window.location.reload());
        }}
      >
        Sair
      </button>
    </div>
  );
}

function CreateGroupSection({ isLoggedIn }: { isLoggedIn: boolean }) {
  const navigate = useNavigate();
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <section className="card">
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
