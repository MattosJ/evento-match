import { Fragment, useEffect, useMemo, useState } from 'react';
import { addDays, chunk, datesBetween, parseDateStr, todayStr, weekdayShort } from '../lib/calendar';
import { formatDate, pad2 } from '../lib/format';

interface TimeGridProps {
  /** Horas exibidas nas linhas (início inclusivo, fim exclusivo). */
  hours: number[];
  /** Intervalo fixo de datas do grupo; null usa uma janela móvel de 7 dias. */
  dateRange: { start: string; end: string } | null;
  minDate: string | null;
  maxDate: string | null;
  /** Chaves "dateStr|HH:00" selecionadas. */
  selected: Set<string>;
  /** Qtde de pessoas por chave (dica visual nas células). */
  counts: Map<string, number>;
  /** Aplicado a cada célula durante o clique/drag. */
  onApply: (keys: string[], mode: 'add' | 'remove') => void;
}

function cellKey(dateStr: string, hour: number): string {
  return `${dateStr}|${pad2(hour)}:00`;
}

function cx(...parts: Array<string | false>): string {
  return parts.filter(Boolean).join(' ');
}

export function TimeGrid({
  hours,
  dateRange,
  minDate,
  maxDate,
  selected,
  counts,
  onApply,
}: TimeGridProps) {
  const [page, setPage] = useState(() => {
    // Se a janela fixa começou no passado, abre na primeira página com datas válidas.
    if (dateRange === null) return 0;
    const today = todayStr();
    if (dateRange.start >= today) return 0;
    const firstAvailable = datesBetween(dateRange.start, dateRange.end).findIndex(
      (date) => date >= today,
    );
    return firstAvailable <= 0 ? 0 : Math.floor(firstAvailable / 7);
  });
  const [drag, setDrag] = useState<'add' | 'remove' | null>(null);

  // Encerra o drag mesmo se o mouse for solto fora da grade.
  useEffect(() => {
    if (drag === null) return undefined;
    const stop = () => setDrag(null);
    window.addEventListener('mouseup', stop);
    return () => window.removeEventListener('mouseup', stop);
  }, [drag]);

  const pages = useMemo(
    () => (dateRange !== null ? chunk(datesBetween(dateRange.start, dateRange.end), 7) : null),
    [dateRange],
  );

  const dates = useMemo(() => {
    if (pages !== null) {
      const safePage = Math.min(page, Math.max(pages.length - 1, 0));
      return pages[safePage] ?? [];
    }
    const start = addDays(todayStr(), page * 7);
    return Array.from({ length: 7 }, (_, index) => addDays(start, index));
  }, [pages, page]);

  const lastPage = pages !== null ? Math.max(pages.length - 1, 0) : null;
  const today = todayStr();

  function isDisabled(dateStr: string, hour?: number): boolean {
    return (
      dateStr < today ||
      (minDate !== null && dateStr < minDate) ||
      (maxDate !== null && dateStr > maxDate) ||
      (hour !== undefined && !hours.includes(hour))
    );
  }

  function startDrag(dateStr: string, hour: number): void {
    if (isDisabled(dateStr, hour)) return;
    const key = cellKey(dateStr, hour);
    const mode = selected.has(key) ? 'remove' : 'add';
    setDrag(mode);
    onApply([key], mode);
  }

  function enterCell(dateStr: string, hour: number): void {
    if (drag === null || isDisabled(dateStr, hour)) return;
    onApply([cellKey(dateStr, hour)], drag);
  }

  function periodLabel(): string {
    if (dates.length === 0) return '—';
    const first = formatDate(dates[0]).slice(0, 5);
    const last = formatDate(dates[dates.length - 1]);
    return dates.length === 1 ? first : `${first} – ${last}`;
  }

  return (
    <div>
      <div className="grid-nav">
        <button
          type="button"
          className="ghost"
          disabled={page === 0}
          onClick={() => setPage((p) => p - 1)}
          aria-label="Semana/dias anteriores"
        >
          ←
        </button>
        <span className="muted">{periodLabel()}</span>
        <button
          type="button"
          className="ghost"
          disabled={lastPage !== null && page >= lastPage}
          onClick={() => setPage((p) => p + 1)}
          aria-label="Próximos dias"
        >
          →
        </button>
      </div>

      <div
        className="time-grid"
        style={{ gridTemplateColumns: `56px repeat(${Math.max(dates.length, 1)}, minmax(0, 1fr))` }}
        onMouseLeave={() => setDrag(null)}
      >
        <div className="tg-corner" />
        {dates.map((dateStr) => (
          <div key={dateStr} className={cx('tg-date', dateStr === today && 'today')}>
            <span>{weekdayShort(dateStr)}</span>
            <span>{parseDateStr(dateStr).getDate()}</span>
          </div>
        ))}

        {hours.map((hour) => (
          <Fragment key={hour}>
            <div className="tg-hour">{pad2(hour)}:00</div>
            {dates.map((dateStr) => {
              const key = cellKey(dateStr, hour);
              const disabled = isDisabled(dateStr, hour);
              const count = counts.get(key) ?? 0;
              return (
                <button
                  key={key}
                  type="button"
                  className={cx(
                    'tg-cell',
                    selected.has(key) && 'selected',
                    !disabled && count > 0 && 'hint',
                    disabled && 'disabled',
                  )}
                  disabled={disabled}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    startDrag(dateStr, hour);
                  }}
                  onMouseEnter={() => enterCell(dateStr, hour)}
                >
                  {count > 0 && <span className="tg-count">{count}</span>}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
