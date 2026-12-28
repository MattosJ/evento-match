import { useMemo, useState } from 'react';
import { DayCalendar } from './DayCalendar';
import { TimeGrid } from './TimeGrid';
import { api } from '../lib/api';
import {
  availabilityKey,
  hasSelectableDates,
  isAvailabilityKeyValid,
  isDateSelectable,
} from '../lib/availability';
import type { GroupDetails } from '../types';

interface AvailabilityEditorProps {
  details: GroupDetails;
  meId: string;
  onSaved: (details: GroupDetails) => void;
}

export function AvailabilityEditor({ details, meId, onSaved }: AvailabilityEditorProps) {
  const { group } = details;
  const isDayTime = group.mode === 'DAY_TIME';
  const [selected, setSelected] = useState<Set<string>>(() => {
    const next = new Set<string>();
    for (const availability of details.availabilities) {
      if (availability.userId !== meId) continue;
      const key = availabilityKey(availability.dateStr, availability.hourSlot);
      // Ignora seleções legadas fora da janela/período ao montar o editor.
      if (isAvailabilityKeyValid(key, group)) next.add(key);
    }
    return next;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSelectAnyDate = hasSelectableDates(group);

  /** Qtde de pessoas por slot: "dateStr" (DAY) ou "dateStr|HH:00" (DAY_TIME). */
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const availability of details.availabilities) {
      const key = availabilityKey(availability.dateStr, availability.hourSlot);
      if (!isAvailabilityKeyValid(key, group)) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [details.availabilities, group]);

  const hours = useMemo(() => {
    const list: number[] = [];
    for (let hour = group.slotStartHour; hour < group.slotEndHour; hour++) list.push(hour);
    return list;
  }, [group.slotStartHour, group.slotEndHour]);

  function toggleDate(dateStr: string): void {
    if (!isDateSelectable(dateStr, group)) return;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(dateStr)) {
        next.delete(dateStr);
      } else {
        next.add(dateStr);
      }
      return next;
    });
  }

  function applyKeys(keys: string[], mode: 'add' | 'remove'): void {
    const validKeys = keys.filter((key) => isAvailabilityKeyValid(key, group));
    if (validKeys.length === 0) return;
    setSelected((current) => {
      const next = new Set(current);
      for (const key of validKeys) {
        if (mode === 'add') next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  async function save(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const slots = [...selected]
        .filter((key) => isAvailabilityKeyValid(key, group))
        .map((key) => {
          const [dateStr, hourSlot] = key.split('|');
          return isDayTime ? { dateStr, hourSlot: hourSlot ?? null } : { dateStr };
        });
      const updated = await api.saveAvailability(group.code, slots);
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2>Minha disponibilidade</h2>
        <span className="muted">{selected.size} selecionado(s)</span>
      </div>

      <p className="muted small-hint">
        {isDayTime
          ? 'Clique e arraste na grade para marcar os horários · número = pessoas disponíveis'
          : 'Clique nos dias em que pode comparecer · número = pessoas disponíveis'}
      </p>

      {!canSelectAnyDate && (
        <p className="muted small-hint availability-closed-notice">
          O período deste grupo já terminou; não há datas disponíveis para marcar.
        </p>
      )}

      {isDayTime ? (
        <TimeGrid
          hours={hours}
          dateRange={
            group.startDate !== null && group.endDate !== null
              ? { start: group.startDate, end: group.endDate }
              : null
          }
          minDate={group.startDate}
          maxDate={group.endDate}
          selected={selected}
          counts={counts}
          onApply={applyKeys}
        />
      ) : (
        <DayCalendar
          selected={selected}
          onToggle={toggleDate}
          minDate={group.startDate}
          maxDate={group.endDate}
          counts={counts}
        />
      )}

      <div className="editor-actions">
        <button className="ghost" disabled={busy || selected.size === 0} onClick={() => setSelected(new Set())}>
          Limpar
        </button>
        <button className="button" disabled={busy} onClick={() => void save()}>
          {busy ? 'Salvando…' : 'Salvar disponibilidade'}
        </button>
      </div>

      {error !== null && <p className="error">{error}</p>}
    </section>
  );
}
