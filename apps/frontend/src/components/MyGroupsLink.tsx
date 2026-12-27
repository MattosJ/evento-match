import { NavLink } from 'react-router-dom';

interface MyGroupsLinkProps {
  pendingInvitesCount: number;
}

function FolderIcon() {
  return (
    <svg
      className="nav-icon"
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
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    </svg>
  );
}

/** Link "Meus Grupos" com ícone, estado ativo e bolinha quando há convites pendentes. */
export function MyGroupsLink({ pendingInvitesCount }: MyGroupsLinkProps) {
  const hasPending = pendingInvitesCount > 0;
  const label = hasPending
    ? `Meus Grupos (${pendingInvitesCount} convite${
        pendingInvitesCount === 1 ? '' : 's'
      } pendente${pendingInvitesCount === 1 ? '' : 's'})`
    : 'Meus Grupos';

  return (
    <NavLink
      className={({ isActive }) =>
        `nav-pill nav-pill-notif${isActive ? ' is-active' : ''}`
      }
      to="/my-groups"
      aria-label={label}
      title={label}
    >
      <FolderIcon />
      <span className="nav-label-full">Meus Grupos</span>
      <span className="nav-label-short" aria-hidden="true">
        Grupos
      </span>
      {hasPending && <span className="notif-dot" aria-hidden="true" />}
    </NavLink>
  );
}
