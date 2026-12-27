import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { User } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MyGroupsLink } from './MyGroupsLink';
import { Skeleton } from './Skeleton';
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

function LogOutIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" x2="9" y1="12" y2="12" />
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
          {auth.status === 'loading' && (
            <span className="sr-only" role="status">
              Carregando sessão…
            </span>
          )}
          {auth.status === 'loading' && (
            <Skeleton className="header-skeleton-nav" height="32px" radius="10px" />
          )}
          {auth.status === 'logged' && (
            <MyGroupsLink pendingInvitesCount={pendingInvitesCount} />
          )}
          <ThemeToggle />
          {auth.status === 'anonymous' && <GoogleSignInButton />}
          {auth.status === 'loading' && (
            <Skeleton className="header-skeleton-user" height="32px" radius="999px" />
          )}
          {auth.status === 'logged' && (
            <div className="user header-user">
              {auth.user.avatarUrl ? (
                <img src={auth.user.avatarUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="avatar-fallback header-avatar" aria-hidden="true">
                  {auth.user.name.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="user-name">{auth.user.name}</span>
              <button
                type="button"
                className="header-logout"
                onClick={handleLogout}
                aria-label="Sair"
                title="Sair"
              >
                <LogOutIcon />
                <span className="header-logout-label">Sair</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
