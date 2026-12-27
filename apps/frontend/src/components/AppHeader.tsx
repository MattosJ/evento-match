import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import type { User } from '../types';
import { GoogleIcon, GoogleSignInButton } from './GoogleSignInButton';
import { FolderIcon, MyGroupsLink } from './MyGroupsLink';
import { Skeleton } from './Skeleton';
import { ThemeToggle } from './ThemeToggle';

type HeaderAuth =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'logged'; user: User };

const MOBILE_MENU_ID = 'mobile-menu';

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

function MenuIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" />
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

function HeaderAvatar({ user }: { user: User }) {
  if (user.avatarUrl) {
    return <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />;
  }
  return (
    <span className="avatar-fallback header-avatar" aria-hidden="true">
      {user.name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Cabeçalho global do app: marca, alternador de tema, autenticação e menu mobile. */
export function AppHeader() {
  const location = useLocation();
  const [auth, setAuth] = useState<HeaderAuth>({ status: 'loading' });
  const [pendingInvitesCount, setPendingInvitesCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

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

  const closeMenu = useCallback((): void => {
    setMenuOpen(false);
  }, []);

  // Fecha o painel ao navegar para outra rota.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  // Garante o layout desktop caso a janela seja alargada com o menu aberto.
  useEffect(() => {
    const query = window.matchMedia('(min-width: 640px)');
    function handleChange(event: MediaQueryListEvent): void {
      if (event.matches) setMenuOpen(false);
    }
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  // Fecha ao clicar fora do cabeçalho ou pressionar Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;

    function handlePointerDown(event: PointerEvent): void {
      const target = event.target;
      if (target instanceof Node && headerRef.current?.contains(target)) return;
      setMenuOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  function handleLogout(): void {
    setMenuOpen(false);
    api
      .logout()
      .catch(() => undefined)
      .finally(() => window.location.reload());
  }

  const isLogged = auth.status === 'logged';
  const menuLinkClass = ({ isActive }: { isActive: boolean }): string =>
    `mobile-menu-link${isActive ? ' is-active' : ''}`;

  return (
    <header className="app-header" ref={headerRef}>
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
          {isLogged && <MyGroupsLink pendingInvitesCount={pendingInvitesCount} />}
          <ThemeToggle />
          {auth.status === 'anonymous' && <GoogleSignInButton />}
          {auth.status === 'loading' && (
            <Skeleton className="header-skeleton-user" height="32px" radius="999px" />
          )}
          {isLogged && (
            <div className="user header-user">
              <HeaderAvatar user={auth.user} />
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
          {auth.status === 'loading' && (
            <Skeleton className="header-skeleton-menu" width="40px" height="40px" radius="10px" />
          )}
          {auth.status !== 'loading' && (
            <button
              ref={menuButtonRef}
              type="button"
              className="mobile-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls={MOBILE_MENU_ID}
              aria-label="Abrir menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          )}
        </div>
      </div>

      {menuOpen && auth.status !== 'loading' && (
        <div className="mobile-menu" id={MOBILE_MENU_ID}>
          <nav className="mobile-menu-inner" aria-label="Menu principal">
            {isLogged && (
              <>
                <div className="mobile-menu-user">
                  {auth.user.avatarUrl ? (
                    <img
                      className="mobile-menu-avatar"
                      src={auth.user.avatarUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="avatar-fallback mobile-menu-avatar" aria-hidden="true">
                      {auth.user.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="mobile-menu-user-name">{auth.user.name}</span>
                </div>

                <div className="mobile-menu-links">
                  <NavLink end to="/" className={menuLinkClass} onClick={closeMenu}>
                    <HomeIcon />
                    <span>Início</span>
                  </NavLink>
                  <NavLink to="/my-groups" className={menuLinkClass} onClick={closeMenu}>
                    <FolderIcon />
                    <span>Meus Grupos</span>
                    {pendingInvitesCount > 0 && (
                      <span
                        className="mobile-menu-badge"
                        aria-label={`${pendingInvitesCount} ${
                          pendingInvitesCount === 1 ? 'convite pendente' : 'convites pendentes'
                        }`}
                      >
                        {pendingInvitesCount}
                      </span>
                    )}
                  </NavLink>
                </div>

                <div className="mobile-menu-divider" aria-hidden="true" />

                <button
                  type="button"
                  className="mobile-menu-logout"
                  onClick={handleLogout}
                >
                  <LogOutIcon />
                  <span>Sair</span>
                </button>
              </>
            )}

            {auth.status === 'anonymous' && (
              <>
                <div className="mobile-menu-links">
                  <NavLink end to="/" className={menuLinkClass} onClick={closeMenu}>
                    <HomeIcon />
                    <span>Início</span>
                  </NavLink>
                </div>

                <div className="mobile-menu-divider" aria-hidden="true" />

                <a
                  className="google-button mobile-menu-google"
                  href="/api/auth/google"
                  onClick={closeMenu}
                >
                  <GoogleIcon />
                  <span>Entrar com Google</span>
                </a>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
