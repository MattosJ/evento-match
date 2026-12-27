import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { User } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MyGroupsLink } from './MyGroupsLink';
import { ThemeToggle } from './ThemeToggle';

type HeaderAuth =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'logged'; user: User };

function BrandIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="4.5" width="18" height="16" rx="3" />
      <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
      <path d="m8.5 15 2.3 2.3 4.7-4.7" />
    </svg>
  );
}

/** Cabeçalho global do app: marca, alternador de tema e autenticação. */
export function AppHeader() {
  const [auth, setAuth] = useState<HeaderAuth>({ status: 'loading' });
  const [pendingInvitesCount, setPendingInvitesCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      try {
        const user = await api.fetchMe();
        if (cancelled) return;
        if (user === null) {
          setAuth({ status: 'anonymous' });
          return;
        }
        setAuth({ status: 'logged', user });
        try {
          const count = await api.fetchPendingInvitesCount();
          if (!cancelled) setPendingInvitesCount(count);
        } catch {
          // A bolinha de convites é complementar; não bloqueia o cabeçalho.
        }
      } catch {
        if (!cancelled) setAuth({ status: 'anonymous' });
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleLogout(): void {
    api
      .logout()
      .catch(() => undefined)
      .finally(() => window.location.reload());
  }

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <Link className="brand" to="/" aria-label="Eventos Match — página inicial">
          <span className="brand-icon" aria-hidden="true">
            <BrandIcon />
          </span>
          <span className="brand-name">
            Eventos <span className="brand-name-accent">Match</span>
          </span>
        </Link>

        <div className="app-header-actions">
          {auth.status === 'logged' && (
            <MyGroupsLink pendingInvitesCount={pendingInvitesCount} />
          )}
          <ThemeToggle />
          {auth.status === 'anonymous' && <GoogleSignInButton />}
          {auth.status === 'logged' && (
            <div className="user header-user">
              {auth.user.avatarUrl && (
                <img src={auth.user.avatarUrl} alt="" referrerPolicy="no-referrer" />
              )}
              <span className="user-name">{auth.user.name}</span>
              <button type="button" className="link" onClick={handleLogout}>
                Sair
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
