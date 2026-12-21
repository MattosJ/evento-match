import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreateGroupModal } from '../components/CreateGroupModal';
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
    api
      .fetchMe()
      .then((user) => {
        if (user === null) {
          setAuth({ status: 'anonymous' });
          return;
        }
        setAuth({ status: 'logged', user });
        // Volta para o grupo cujo código o usuário digitou antes do login.
        const pending = sessionStorage.getItem('pending_group_code');
        if (pending !== null) {
          sessionStorage.removeItem('pending_group_code');
          navigate(`/g/${pending}`);
        }
      })
      .catch(() => setAuth({ status: 'anonymous' }));
  }, [navigate]);

  if (auth.status === 'loading') {
    return <p className="muted center">Carregando…</p>;
  }

  const isLoggedIn = auth.status === 'logged';

  return (
    <main className="container">
      <header className="page-header">
        <h1>Eventos Match</h1>
        {isLoggedIn && <LoggedUser user={auth.user} />}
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

function JoinGroupCard({ isLoggedIn }: { isLoggedIn: boolean }) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean.length === 0) return;

    // Sem sessão: guarda o código e pede login; o callback volta para cá.
    if (!isLoggedIn) {
      sessionStorage.setItem('pending_group_code', clean);
      window.location.href = '/api/auth/google';
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { group } = await api.joinGroup(clean);
      navigate(`/g/${group.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Entrar em um grupo</h2>
      <form className="form" onSubmit={handleSubmit}>
        <div className="row join-row">
          <label className="grow">
            Código do grupo
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="Ex.: K7QP2M"
              maxLength={12}
              required
            />
          </label>
          <button className="button" disabled={busy || code.trim().length === 0}>
            Entrar
          </button>
        </div>
        {error !== null && <p className="error">{error}</p>}
      </form>
    </section>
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
