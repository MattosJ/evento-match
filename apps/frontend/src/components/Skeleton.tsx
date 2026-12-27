import type { CSSProperties } from 'react';

interface SkeletonProps {
  width?: string;
  height?: string;
  radius?: string;
  className?: string;
  style?: CSSProperties;
}

/** Bloco de carregamento com shimmer que respeita os temas claro e escuro. */
export function Skeleton({ width, height = '14px', radius, className, style }: SkeletonProps) {
  return (
    <span
      className={className ? `skeleton ${className}` : 'skeleton'}
      style={{ width, height, borderRadius: radius, ...style }}
      aria-hidden="true"
    />
  );
}

/** Placeholders dos dois cards de ação da Home enquanto a sessão é verificada. */
export function HomeActionsSkeleton() {
  return (
    <div className="skeleton-stack" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>

      <section className="card home-skeleton-card" aria-hidden="true">
        <Skeleton width="46%" height="22px" />
        <Skeleton width="38%" height="13px" />
        <div className="skeleton-row">
          <Skeleton className="skeleton-grow" height="48px" radius="10px" />
          <Skeleton width="112px" height="48px" radius="10px" />
        </div>
      </section>

      <section className="card home-skeleton-card" aria-hidden="true">
        <Skeleton width="38%" height="22px" />
        <Skeleton width="82%" height="13px" />
        <Skeleton width="156px" height="48px" radius="10px" />
      </section>
    </div>
  );
}

/** Skeleton compacto da prévia "Meus Grupos" na Home. */
export function HomeGroupsSkeleton() {
  return (
    <div className="home-groups-list" role="status" aria-live="polite">
      <span className="sr-only">Carregando seus grupos…</span>
      {[0, 1].map((index) => (
        <div
          className="card home-group-card home-group-card-skeleton"
          key={index}
          aria-hidden="true"
        >
          <div className="skeleton-row skeleton-between">
            <Skeleton width="52%" height="18px" />
            <Skeleton width="72px" height="22px" radius="999px" />
          </div>
          <div className="skeleton-row">
            <Skeleton width="64px" height="20px" radius="999px" />
            <Skeleton width="58px" height="20px" radius="6px" />
          </div>
          <div className="skeleton-progress">
            <div className="skeleton-row skeleton-between">
              <Skeleton width="124px" height="12px" />
              <Skeleton width="30px" height="12px" />
            </div>
            <Skeleton height="8px" radius="999px" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Skeleton dos cards da página Meus Grupos. */
export function MyGroupsSkeleton() {
  return (
    <div className="group-list" role="status" aria-live="polite">
      <span className="sr-only">Carregando seus grupos…</span>
      {[0, 1, 2].map((index) => (
        <article className="card group-card skeleton-card" key={index} aria-hidden="true">
          <div className="group-card-head">
            <div className="skeleton-stack">
              <Skeleton width="58%" height="20px" />
              <div className="skeleton-row">
                <Skeleton width="72px" height="22px" radius="999px" />
                <Skeleton width="64px" height="20px" radius="6px" />
              </div>
            </div>
            <Skeleton width="78px" height="24px" radius="999px" />
          </div>

          <div className="progress-block">
            <div className="skeleton-row skeleton-between">
              <Skeleton width="128px" height="12px" />
              <Skeleton width="34px" height="12px" />
            </div>
            <Skeleton height="8px" radius="999px" />
          </div>

          <Skeleton className="skeleton-slot-line" width="72%" height="13px" />

          <div className="skeleton-row">
            <Skeleton width="104px" height="38px" radius="8px" />
            <Skeleton width="156px" height="38px" radius="8px" />
          </div>
        </article>
      ))}
    </div>
  );
}

/** Skeleton da página de detalhes do grupo (cabeçalho, itens, membros e ranking). */
export function GroupPageSkeleton() {
  return (
    <main className="container" role="status" aria-live="polite">
      <span className="sr-only">Carregando grupo…</span>

      <header className="page-header skeleton-page-header" aria-hidden="true">
        <div className="skeleton-stack skeleton-header-main">
          <Skeleton width="min(280px, 68vw)" height="30px" />
          <Skeleton width="min(420px, 82vw)" height="14px" />
          <div className="skeleton-row">
            <Skeleton width="72px" height="24px" radius="6px" />
            <Skeleton width="96px" height="24px" radius="999px" />
            <Skeleton width="58px" height="24px" radius="999px" />
          </div>
        </div>
        <Skeleton width="68px" height="20px" radius="6px" />
      </header>

      <section className="card skeleton-panel" aria-hidden="true">
        <div className="skeleton-row skeleton-between">
          <Skeleton width="128px" height="22px" />
          <Skeleton width="152px" height="24px" radius="999px" />
        </div>
        <Skeleton width="88%" height="13px" />
        <div className="skeleton-row">
          <Skeleton className="skeleton-input-main" height="40px" radius="8px" />
          <Skeleton className="skeleton-input-qty" height="40px" radius="8px" />
          <Skeleton width="132px" height="40px" radius="8px" />
        </div>
        <div className="skeleton-list">
          {[0, 1, 2].map((index) => (
            <div className="skeleton-list-row" key={index}>
              <div className="skeleton-stack skeleton-grow">
                <Skeleton width="38%" height="15px" />
                <Skeleton width="26%" height="12px" />
              </div>
              <Skeleton width="92px" height="32px" radius="8px" />
            </div>
          ))}
        </div>
      </section>

      <section className="card skeleton-panel" aria-hidden="true">
        <Skeleton width="154px" height="22px" />
        <div className="skeleton-member-list">
          {[0, 1, 2, 3].map((index) => (
            <div className="skeleton-member-row" key={index}>
              <Skeleton width="28px" height="28px" radius="999px" />
              <Skeleton className="skeleton-member-name" height="14px" />
              <Skeleton width="88px" height="22px" radius="999px" />
            </div>
          ))}
        </div>
      </section>

      <section className="card skeleton-panel" aria-hidden="true">
        <div className="skeleton-row skeleton-between">
          <Skeleton width="176px" height="22px" />
          <Skeleton width="142px" height="13px" />
        </div>
        <div className="skeleton-list">
          {[0, 1, 2].map((index) => (
            <div className="skeleton-match-row" key={index}>
              <Skeleton width="26px" height="16px" />
              <div className="skeleton-stack skeleton-grow">
                <Skeleton width="52%" height="15px" />
                <Skeleton height="8px" radius="999px" />
                <Skeleton width="68%" height="12px" />
              </div>
              <Skeleton width="86px" height="32px" radius="8px" />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

/** Skeleton interno do card "O que levar". */
export function GroupItemsSkeleton() {
  return (
    <div className="items-block" role="status" aria-live="polite">
      <span className="sr-only">Carregando itens…</span>
      <Skeleton className="skeleton-block-title" width="112px" height="14px" />
      <div className="item-list" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <div className="item-row skeleton-item-row" key={index}>
            <div className="skeleton-stack skeleton-grow">
              <Skeleton width="42%" height="15px" />
              <Skeleton width="30%" height="12px" />
            </div>
            <div className="skeleton-row">
              <Skeleton width="82px" height="30px" radius="8px" />
              <Skeleton width="72px" height="30px" radius="8px" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton interno da lista de convites do grupo restrito. */
export function GroupInvitesSkeleton() {
  return (
    <div className="invite-list" role="status" aria-live="polite">
      <span className="sr-only">Carregando convites…</span>
      {[0, 1].map((index) => (
        <div className="invite-skeleton-row" key={index} aria-hidden="true">
          <Skeleton className="skeleton-grow" width="54%" height="14px" />
          <Skeleton width="66px" height="22px" radius="999px" />
        </div>
      ))}
    </div>
  );
}
