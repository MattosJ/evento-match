import { weekdayShort } from '../lib/calendar';
import { formatDate } from '../lib/format';
import type { GroupDetails, MatchSlot } from '../types';

interface MatchListProps {
  details: GroupDetails;
  isOwner: boolean;
  onConfirm: (slot: MatchSlot) => void;
  /** Chave do slot sendo confirmado (para desabilitar o botão). */
  confirmingKey: string | null;
}

export function MatchList({ details, isOwner, onConfirm, confirmingKey }: MatchListProps) {
  const { group, members, match } = details;
  const ruleLabel = group.matchRule === 'ALL' ? 'todos' : 'maioria (> 50%)';
  const namesById = new Map(members.map((member) => [member.userId, member.name] as const));

  return (
    <section className="card">
      <div className="card-head">
        <h2>Ranking de horários</h2>
        <span className="muted">
          {match.totalMembers} membro(s) · match exige: {ruleLabel}
        </span>
      </div>

      {match.slots.length === 0 ? (
        <p className="muted">Ninguém marcou disponibilidade ainda.</p>
      ) : (
        <ol className="match-list">
          {match.slots.map((slot, index) => {
            const key = `${slot.dateStr}T${slot.hourSlot ?? ''}`;
            const percent =
              match.totalMembers === 0 ? 0 : (slot.count / match.totalMembers) * 100;
            return (
              <li key={key} className={slot.isMatch ? 'match-item is-match' : 'match-item'}>
                <span className="match-rank">#{index + 1}</span>

                <div className="match-main">
                  <div className="match-when">
                    <strong>
                      {weekdayShort(slot.dateStr)}, {formatDate(slot.dateStr)}
                      {slot.hourSlot !== null ? ` · ${slot.hourSlot}` : ''}
                    </strong>
                    {slot.isMatch && <span className="badge badge-ok">match ✓</span>}
                  </div>

                  <div className="match-bar">
                    <span style={{ width: `${percent}%` }} />
                  </div>

                  <div className="match-people muted">
                    {slot.count}/{match.totalMembers} — vão:{' '}
                    {slot.matchedUserIds.map((id) => namesById.get(id) ?? id).join(', ') || '—'}
                    {slot.missingUsers.length > 0 && (
                      <> · faltam: {slot.missingUsers.map((user) => user.name).join(', ')}</>
                    )}
                  </div>
                </div>

                {isOwner && group.status === 'OPEN' && (
                  <button
                    type="button"
                    className="button small"
                    disabled={confirmingKey === key}
                    onClick={() => onConfirm(slot)}
                  >
                    {confirmingKey === key ? 'Confirmando…' : 'Confirmar'}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
