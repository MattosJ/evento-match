import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../lib/api';
import { ITEM_APPROVAL_LABELS, itemApprovalDescription } from '../lib/itemApproval';
import {
  ITEM_QUANTITY_UNITS,
  MAX_ITEM_QUANTITY_PARTS,
  hasInvalidQuantityPart,
  serializeItemQuantity,
  type ItemQuantityPart,
} from '../lib/itemQuantity';
import type { EventItem, ItemApprovalMode } from '../types';
import { GroupItemsSkeleton } from './Skeleton';

interface GroupItemsCardProps {
  groupId: string;
  meId: string;
  isOwner: boolean;
  itemApprovalMode: ItemApprovalMode;
  membersCount: number;
  /** Evento confirmado: a lista oficial fica travada para novos itens. */
  confirmed: boolean;
}

/** Lista colaborativa "O que levar" com status das sugestões recalculado pelo backend. */
export function GroupItemsCard({
  groupId,
  meId,
  isOwner,
  itemApprovalMode,
  membersCount,
  confirmed,
}: GroupItemsCardProps) {
  const [items, setItems] = useState<EventItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [quantityParts, setQuantityParts] = useState<ItemQuantityPart[]>([
    { amount: '', unit: 'un' },
  ]);
  const [adding, setAdding] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const locked = confirmed;
  const quantityInvalid = hasInvalidQuantityPart(quantityParts);

  const loadItems = useCallback(async () => {
    try {
      const data = await api.fetchGroupItems(groupId);
      setItems(data.items);
      setLoadError(null);
    } catch (err) {
      setItems(null);
      setLoadError(err instanceof Error ? err.message : 'Erro inesperado');
    }
  }, [groupId]);

  // Recarrega quando o grupo muda de modo ou quando entram/saem membros,
  // pois o quórum e o status efetivo dos itens dependem desses dados.
  useEffect(() => {
    void loadItems();
  }, [loadItems, itemApprovalMode, membersCount]);

  async function runItemAction(
    itemId: string,
    action: () => Promise<{ item: EventItem }>,
  ): Promise<void> {
    setBusyItemId(itemId);
    setActionError(null);
    try {
      const { item: updated } = await action();
      setItems((current) =>
        current === null
          ? current
          : current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleDelete(item: EventItem): Promise<void> {
    setBusyItemId(item.id);
    setActionError(null);
    try {
      await api.deleteGroupItem(groupId, item.id);
      setItems((current) =>
        current === null ? current : current.filter((entry) => entry.id !== item.id),
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setBusyItemId(null);
    }
  }

  function updateQuantityPart(index: number, patch: Partial<ItemQuantityPart>): void {
    setQuantityParts((current) =>
      current.map((part, partIndex) =>
        partIndex === index ? { ...part, ...patch } : part,
      ),
    );
  }

  function addQuantityPart(): void {
    setQuantityParts((current) =>
      current.length >= MAX_ITEM_QUANTITY_PARTS
        ? current
        : [...current, { amount: '', unit: 'un' }],
    );
  }

  function removeQuantityPart(index: number): void {
    setQuantityParts((current) =>
      current.length <= 1 ? current : current.filter((_, partIndex) => partIndex !== index),
    );
  }

  async function handleAdd(event: FormEvent): Promise<void> {
    event.preventDefault();
    const cleanName = name.trim();
    if (locked || quantityInvalid || cleanName.length === 0) return;

    setAdding(true);
    setActionError(null);
    try {
      const { item } = await api.createGroupItem(groupId, {
        name: cleanName,
        quantity: serializeItemQuantity(quantityParts),
      });
      setItems((current) => (current === null ? current : [...current, item]));
      if (items === null) void loadItems();
      setName('');
      setQuantityParts([{ amount: '', unit: 'un' }]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setAdding(false);
    }
  }

  const approved = (items ?? []).filter((item) => item.effectiveStatus === 'APPROVED');
  const pending = (items ?? []).filter((item) => item.effectiveStatus === 'PENDING');
  const rejected = (items ?? []).filter((item) => item.effectiveStatus === 'REJECTED');

  return (
    <section className="card items-card">
      <div className="card-head">
        <h2>O que levar</h2>
        <span className="badge badge-owner">{ITEM_APPROVAL_LABELS[itemApprovalMode]}</span>
      </div>
      <p className="muted small-hint">
        {itemApprovalDescription(itemApprovalMode)}
        {isOwner && ' Você pode alterar essa regra em “Editar grupo”.'}
      </p>

      {locked && (
        <p className="item-locked-notice" role="status">
          Evento confirmado: a lista de itens está travada e não aceita novos itens.
        </p>
      )}

      <form className={locked ? 'item-add-form is-locked' : 'item-add-form'} onSubmit={handleAdd}>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={isOwner ? 'Ex.: Carvão' : 'Sugerir item (ex.: Gelo)'}
          maxLength={120}
          aria-label="Nome do item"
          disabled={adding || locked}
        />
        <div className="item-qty-rows">
          {quantityParts.map((part, index) => (
            <div key={index} className="item-qty-row">
              <input
                className="item-qty-amount"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={part.amount}
                onChange={(event) => updateQuantityPart(index, { amount: event.target.value })}
                placeholder="Qtd."
                aria-label={
                  quantityParts.length > 1 ? `Quantidade ${index + 1}` : 'Quantidade'
                }
                disabled={adding || locked}
              />
              <select
                className="item-unit-select"
                value={part.unit}
                onChange={(event) =>
                  updateQuantityPart(index, {
                    unit: event.target.value as ItemQuantityPart['unit'],
                  })
                }
                aria-label={quantityParts.length > 1 ? `Unidade ${index + 1}` : 'Unidade'}
                disabled={adding || locked}
              >
                {ITEM_QUANTITY_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              {quantityParts.length > 1 && (
                <button
                  type="button"
                  className="ghost small-ghost item-qty-remove"
                  onClick={() => removeQuantityPart(index)}
                  disabled={adding || locked}
                  aria-label={`Remover quantidade ${index + 1}`}
                  title="Remover"
                >
                  ×
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            className="ghost small-ghost item-add-unit"
            onClick={addQuantityPart}
            disabled={adding || locked || quantityParts.length >= MAX_ITEM_QUANTITY_PARTS}
          >
            + unidade
          </button>
        </div>
        <button
          type="submit"
          className="button small"
          disabled={adding || locked || name.trim().length === 0 || quantityInvalid}
        >
          {adding ? 'Adicionando…' : isOwner ? 'Adicionar à lista' : 'Sugerir item'}
        </button>
      </form>
      {!locked && (
        <p className="muted small-hint item-add-hint">
          {addFormHint(isOwner, itemApprovalMode)}
        </p>
      )}
      {!locked && quantityInvalid && (
        <p className="error small-hint item-qty-error">
          Informe uma quantidade maior que zero em cada campo preenchido.
        </p>
      )}

      {loadError !== null && <p className="error">{loadError}</p>}
      {actionError !== null && <p className="error">{actionError}</p>}

      {items === null && loadError === null && <GroupItemsSkeleton />}

      {items !== null && approved.length === 0 && pending.length === 0 && rejected.length === 0 && (
        <p className="muted">
          Nenhum item na lista ainda. {isOwner
            ? 'Adicione o que já está combinado levar.'
            : 'Envie a primeira sugestão do que levar.'}
        </p>
      )}

      {approved.length > 0 && (
        <div className="items-block">
          <h3>Lista oficial</h3>
          <ul className="item-list">
            {approved.map((item) => (
              <li key={item.id} className="item-row">
                <ItemSummary item={item} meId={meId} />
                <div className="item-actions">
                  {item.assignedTo !== null ? (
                    <>
                      <span
                        className={
                          item.assignedTo.id === meId ? 'badge badge-ok' : 'badge badge-assigned'
                        }
                      >
                        {item.assignedTo.id === meId
                          ? 'Você se responsabilizou'
                          : `Responsável: ${item.assignedTo.name}`}
                      </span>
                      {item.assignedTo.id === meId && (
                        <button
                          type="button"
                          className="ghost small-ghost"
                          disabled={busyItemId === item.id}
                          onClick={() =>
                            void runItemAction(item.id, () =>
                              api.toggleGroupItemAssignment(groupId, item.id),
                            )
                          }
                        >
                          Cancelar responsabilidade
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="button small"
                      disabled={busyItemId === item.id}
                      onClick={() =>
                        void runItemAction(item.id, () =>
                          api.toggleGroupItemAssignment(groupId, item.id),
                        )
                      }
                    >
                      Responsabilizar-se
                    </button>
                  )}
                  {isOwner && !item.isCreatorPrelist && (
                    <button
                      type="button"
                      className="ghost small-ghost"
                      disabled={busyItemId === item.id}
                      title="Colocar em votação novamente"
                      onClick={() =>
                        void runItemAction(item.id, () =>
                          api.reopenGroupItemVote(groupId, item.id),
                        )
                      }
                    >
                      Voltar para votação
                    </button>
                  )}
                  {isOwner && (
                    <button
                      type="button"
                      className="ghost small-ghost danger"
                      disabled={busyItemId === item.id}
                      onClick={() => void handleDelete(item)}
                    >
                      Remover
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pending.length > 0 && (
        <div className="items-block">
          <h3>Sugestões pendentes</h3>
          <ul className="item-list">
            {pending.map((item) => {
              const busy = busyItemId === item.id;
              const canDelete = isOwner || item.createdById === meId;
              const canVote = itemApprovalMode !== 'CREATOR_ONLY';
              const canDecide = isOwner && itemApprovalMode !== 'MAJORITY_ONLY';
              return (
                <li key={item.id} className="item-row item-row-pending">
                  <ItemSummary item={item} meId={meId}>
                    {item.assignedTo !== null && (
                      <p className="item-reservation-warning">
                        {item.assignedTo.id === meId
                          ? 'Você já se responsabilizou por este item'
                          : `Responsável: ${item.assignedTo.name}`}{' '}
                        — aguardando novo quórum de votos.
                      </p>
                    )}
                  </ItemSummary>
                  <div className="item-actions">
                    {canVote ? (
                      <>
                        <span
                          className={
                            item.validVotesCount >= item.requiredVotes
                              ? 'vote-count vote-met'
                              : 'vote-count'
                          }
                        >
                          {item.validVotesCount}/{item.requiredVotes} votos
                        </span>
                        <button
                          type="button"
                          className={
                            item.hasUserVoted
                              ? 'ghost small-ghost vote-active'
                              : 'ghost small-ghost'
                          }
                          disabled={busy}
                          onClick={() =>
                            void runItemAction(item.id, () =>
                              api.toggleGroupItemVote(groupId, item.id),
                            )
                          }
                        >
                          {item.hasUserVoted ? 'Desaprovar' : 'Aprovar'}
                        </button>
                      </>
                    ) : (
                      <span className="badge">Aguardando o criador</span>
                    )}
                    {canDecide && (
                      <>
                        <button
                          type="button"
                          className="button small"
                          disabled={busy}
                          onClick={() =>
                            void runItemAction(item.id, () =>
                              api.decideGroupItem(groupId, item.id, 'APPROVED'),
                            )
                          }
                        >
                          Aprovar
                        </button>
                        <button
                          type="button"
                          className="ghost small-ghost danger"
                          disabled={busy}
                          onClick={() =>
                            void runItemAction(item.id, () =>
                              api.decideGroupItem(groupId, item.id, 'REJECTED'),
                            )
                          }
                        >
                          Rejeitar
                        </button>
                      </>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="ghost small-ghost danger"
                        disabled={busy}
                        onClick={() => void handleDelete(item)}
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {rejected.length > 0 && (
        <div className="items-block">
          <h3>Rejeitadas</h3>
          <ul className="item-list">
            {rejected.map((item) => {
              const busy = busyItemId === item.id;
              const canReapprove = isOwner && itemApprovalMode !== 'MAJORITY_ONLY';
              return (
                <li key={item.id} className="item-row item-row-rejected">
                  <ItemSummary item={item} meId={meId}>
                    <p className="item-rejected-note">Rejeitada pelo criador.</p>
                  </ItemSummary>
                  <div className="item-actions">
                    {canReapprove && (
                      <button
                        type="button"
                        className="ghost small-ghost"
                        disabled={busy}
                        onClick={() =>
                          void runItemAction(item.id, () =>
                            api.decideGroupItem(groupId, item.id, 'APPROVED'),
                          )
                        }
                      >
                        Aprovar
                      </button>
                    )}
                    {isOwner && (
                      <button
                        type="button"
                        className="ghost small-ghost danger"
                        disabled={busy}
                        onClick={() => void handleDelete(item)}
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

interface ItemSummaryProps {
  item: EventItem;
  meId: string;
  children?: ReactNode;
}

function ItemSummary({ item, meId, children }: ItemSummaryProps) {
  return (
    <div className="item-main">
      <div className="item-title">
        <strong>{item.name}</strong>
        {item.quantity !== null && <span className="muted item-qty">{item.quantity}</span>}
        {item.isCreatorPrelist && <span className="item-tag">pré-lista</span>}
      </div>
      <span className="muted item-author">
        {item.isCreatorPrelist
          ? 'Adicionado pelo criador'
          : item.createdById === meId
            ? 'Sugerido por você'
            : `Sugerido por ${item.createdBy.name}`}
      </span>
      {children}
    </div>
  );
}

function addFormHint(isOwner: boolean, mode: ItemApprovalMode): string {
  if (isOwner) {
    return 'Itens adicionados por você entram direto na lista oficial.';
  }
  if (mode === 'CREATOR_ONLY') {
    return 'Sua sugestão será avaliada pelo criador do grupo.';
  }
  if (mode === 'MAJORITY_ONLY') {
    return 'Sua sugestão começa com o seu voto e é aprovada por maioria dos membros.';
  }
  return 'Sua sugestão começa com o seu voto e é aprovada pelo criador ou pela maioria dos membros.';
}
