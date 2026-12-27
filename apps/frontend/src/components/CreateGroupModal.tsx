import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { addDays, todayStr } from '../lib/calendar';
import { pad2 } from '../lib/format';
import { ITEM_APPROVAL_OPTIONS, itemApprovalDescription } from '../lib/itemApproval';
import type { Group, GroupMode, ItemApprovalMode, MatchRule } from '../types';

interface CreateGroupModalProps {
  onClose: () => void;
  onCreated: (group: Group) => void;
}

export function CreateGroupModal({ onClose, onCreated }: CreateGroupModalProps) {
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<GroupMode>('DAY');
  const [matchRule, setMatchRule] = useState<MatchRule>('MAJORITY');
  const [creatorOnlyInvite, setCreatorOnlyInvite] = useState(false);
  const [itemApprovalMode, setItemApprovalMode] = useState<ItemApprovalMode>(
    'CREATOR_OR_MAJORITY',
  );
  const [useRange, setUseRange] = useState(false);
  const [startDate, setStartDate] = useState(() => todayStr());
  const [endDate, setEndDate] = useState(() => addDays(todayStr(), 14));
  const [startHour, setStartHour] = useState(8);
  const [endHour, setEndHour] = useState(22);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const startOptions = Array.from({ length: 24 }, (_, hour) => hour).filter((hour) => hour < endHour);
  const endOptions = Array.from({ length: 24 }, (_, hour) => hour + 1).filter((hour) => hour > startHour);

  function handleStartHourChange(hour: number): void {
    setStartHour(hour);
    if (hour >= endHour) setEndHour(Math.min(24, hour + 1));
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (useRange && startDate > endDate) {
      setError('A data inicial deve ser anterior ou igual à final.');
      return;
    }
    if (mode === 'DAY_TIME' && startHour >= endHour) {
      setError('A hora final deve ser maior que a inicial.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { group } = await api.createGroup({
        title: title.trim(),
        mode,
        matchRule,
        startDate: useRange ? startDate : null,
        endDate: useRange ? endDate : null,
        creatorOnlyInvite,
        itemApprovalMode,
        ...(mode === 'DAY_TIME' ? { slotStartHour: startHour, slotEndHour: endHour } : {}),
      });
      onCreated(group);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Criar novo grupo">
        <div className="modal-head">
          <h2>Novo grupo</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          <label>
            Título
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Ex.: Viagem à praia"
              maxLength={120}
              required
              autoFocus
            />
          </label>

          <div className="field">
            <span className="field-label">Modo</span>
            <div className="segmented">
              <button
                type="button"
                className={mode === 'DAY' ? 'seg active' : 'seg'}
                onClick={() => setMode('DAY')}
              >
                Só o dia
              </button>
              <button
                type="button"
                className={mode === 'DAY_TIME' ? 'seg active' : 'seg'}
                onClick={() => setMode('DAY_TIME')}
              >
                Dia e horário
              </button>
            </div>
          </div>

          <div className="field">
            <span className="field-label">Regra de match</span>
            <div className="segmented">
              <button
                type="button"
                className={matchRule === 'MAJORITY' ? 'seg active' : 'seg'}
                onClick={() => setMatchRule('MAJORITY')}
              >
                Maioria (&gt; 50%)
              </button>
              <button
                type="button"
                className={matchRule === 'ALL' ? 'seg active' : 'seg'}
                onClick={() => setMatchRule('ALL')}
              >
                Todos
              </button>
            </div>
            <p className="muted small-hint">
              {matchRule === 'ALL'
                ? 'Um slot só aparece como match se todos os membros puderem.'
                : 'Um slot aparece como match se mais da metade dos membros puder.'}
            </p>
          </div>

          <div className="field">
            <span className="field-label">Só o criador convida</span>
            <div className="choice-cards" role="radiogroup" aria-label="Só o criador convida">
              <label className={creatorOnlyInvite ? 'choice-card' : 'choice-card active'}>
                <input
                  type="radio"
                  name="creatorOnlyInvite"
                  checked={!creatorOnlyInvite}
                  onChange={() => setCreatorOnlyInvite(false)}
                />
                <span className="choice-body">
                  <strong>Não</strong>
                  <span className="choice-desc">
                    Qualquer pessoa com o link ou código pode entrar no grupo.
                  </span>
                </span>
              </label>
              <label className={creatorOnlyInvite ? 'choice-card active' : 'choice-card'}>
                <input
                  type="radio"
                  name="creatorOnlyInvite"
                  checked={creatorOnlyInvite}
                  onChange={() => setCreatorOnlyInvite(true)}
                />
                <span className="choice-body">
                  <strong>Sim</strong>
                  <span className="choice-desc">
                    Apenas você poderá convidar pessoas informando o e-mail Google delas.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <label>
            Aprovação de itens sugeridos
            <select
              value={itemApprovalMode}
              onChange={(event) => setItemApprovalMode(event.target.value as ItemApprovalMode)}
            >
              {ITEM_APPROVAL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <p className="muted small-hint item-approval-hint">
            {itemApprovalDescription(itemApprovalMode)}
          </p>

          <label className="check">
            <input
              type="checkbox"
              checked={useRange}
              onChange={(event) => setUseRange(event.target.checked)}
            />
            Limitar intervalo de datas
          </label>

          {useRange && (
            <div className="row">
              <label>
                De
                <input
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  required
                />
              </label>
              <label>
                Até
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  required
                />
              </label>
            </div>
          )}

          {mode === 'DAY_TIME' && (
            <div className="row">
              <label>
                Das
                <select
                  value={startHour}
                  onChange={(event) => handleStartHourChange(Number(event.target.value))}
                >
                  {startOptions.map((hour) => (
                    <option key={hour} value={hour}>
                      {pad2(hour)}:00
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Até
                <select
                  value={endHour}
                  onChange={(event) => setEndHour(Number(event.target.value))}
                >
                  {endOptions.map((hour) => (
                    <option key={hour} value={hour}>
                      {pad2(hour)}:00
                    </option>
                  ))}
                </select>
              </label>
              <p className="muted small-hint">
                Último slot disponível: {pad2(endHour - 1)}:00
              </p>
            </div>
          )}

          {error !== null && <p className="error">{error}</p>}

          <div className="modal-actions">
            <button type="button" className="ghost" onClick={onClose}>
              Cancelar
            </button>
            <button className="button" disabled={busy || title.trim().length === 0}>
              {busy ? 'Criando…' : 'Criar grupo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
