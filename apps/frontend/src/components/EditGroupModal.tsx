import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { ITEM_APPROVAL_OPTIONS, itemApprovalDescription } from '../lib/itemApproval';
import type { Group, ItemApprovalMode } from '../types';

interface EditGroupModalProps {
  group: Group;
  onClose: () => void;
  onSaved: (group: Group) => void;
}

/** Modal de edição de título e descrição do grupo (somente o criador). */
export function EditGroupModal({ group, onClose, onSaved }: EditGroupModalProps) {
  const [title, setTitle] = useState(group.title);
  const [description, setDescription] = useState(group.description ?? '');
  const [itemApprovalMode, setItemApprovalMode] = useState<ItemApprovalMode>(
    group.itemApprovalMode,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length === 0) {
      setError('Informe um título para o grupo.');
      return;
    }
    const cleanDescription = description.trim();

    setBusy(true);
    setError(null);
    try {
      const { group: updated } = await api.updateGroup(group.id, {
        title: cleanTitle,
        description: cleanDescription.length === 0 ? null : cleanDescription,
        itemApprovalMode,
      });
      onSaved(updated);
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
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Editar grupo">
        <div className="modal-head">
          <h2>Editar grupo</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          <label>
            Título
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              required
              autoFocus
            />
          </label>

          <label>
            Descrição (opcional)
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Ex.: Levar pratos e bebidas para compartilhar"
              maxLength={500}
              rows={3}
            />
            <span className="field-hint">{description.trim().length}/500</span>
          </label>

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
            {itemApprovalDescription(itemApprovalMode)} Alterações na regra recalculam
            automaticamente as sugestões existentes.
          </p>

          {error !== null && <p className="error">{error}</p>}

          <div className="modal-actions">
            <button type="button" className="ghost" disabled={busy} onClick={onClose}>
              Cancelar
            </button>
            <button className="button" disabled={busy || title.trim().length === 0}>
              {busy ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
