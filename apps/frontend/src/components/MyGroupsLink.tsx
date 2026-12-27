import { Link } from 'react-router-dom';

interface MyGroupsLinkProps {
  pendingInvitesCount: number;
}

/** Link "Meus Grupos" com bolinha laranja quando há convites pendentes. */
export function MyGroupsLink({ pendingInvitesCount }: MyGroupsLinkProps) {
  const hasPending = pendingInvitesCount > 0;
  const label = hasPending
    ? `Meus Grupos (${pendingInvitesCount} convite${
        pendingInvitesCount === 1 ? '' : 's'
      } pendente${pendingInvitesCount === 1 ? '' : 's'})`
    : 'Meus Grupos';

  return (
    <Link className="nav-pill nav-pill-notif" to="/my-groups" aria-label={label} title={label}>
      <span className="nav-label-full">Meus Grupos</span>
      <span className="nav-label-short" aria-hidden="true">
        Grupos
      </span>
      {hasPending && <span className="notif-dot" aria-hidden="true" />}
    </Link>
  );
}
