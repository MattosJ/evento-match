import { useMemo, useState } from 'react';
import { monthLabel, monthMatrix, parseDateStr, todayStr } from '../lib/calendar';

interface DayCalendarProps {
  /** Datas "YYYY-MM-DD" selecionadas. */
  selected: Set<string>;
  onToggle: (dateStr: string) => void;
  minDate: string | null;
  maxDate: string | null;
  /** Qtde de pessoas disponíveis por data (dica visual). */
  counts: Map<string, number>;
}

const WEEKDAY_LABELS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function cx(...parts: Array<string | false>): string {
  return parts.filter(Boolean).join(' ');
}

export function DayCalendar({ selected, onToggle, minDate, maxDate, counts }: DayCalendarProps) {
  const today = todayStr();
  const [view, setView] = useState(() => {
    // Se a janela começou no passado, abre no mês atual (ou no início, se futuro).
    const base = parseDateStr(minDate !== null && minDate > today ? minDate : today);
    return { year: base.getFullYear(), month: base.getMonth() };
  });

  const weeks = useMemo(() => monthMatrix(view.year, view.month), [view]);

  function move(delta: number): void {
    setView((current) => {
      const total = current.year * 12 + current.month + delta;
      return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
    });
  }

  function isDisabled(dateStr: string): boolean {
    return (
      dateStr < today ||
      (minDate !== null && dateStr < minDate) ||
      (maxDate !== null && dateStr > maxDate)
    );
  }

  return (
    <div>
      <div className="grid-nav">
        <button type="button" className="ghost" onClick={() => move(-1)} aria-label="Mês anterior">
          ←
        </button>
        <span className="muted">{monthLabel(view.year, view.month)}</span>
        <button type="button" className="ghost" onClick={() => move(1)} aria-label="Próximo mês">
          →
        </button>
      </div>

      <div className="cal-grid">
        {WEEKDAY_LABELS.map((label, index) => (
          <div key={`${label}-${index}`} className="cal-weekday">
            {label}
          </div>
        ))}
        {weeks.flat().map((dateStr, index) =>
          dateStr === null ? (
            <div key={`empty-${index}`} className="cal-day" />
          ) : (
            <button
              key={dateStr}
              type="button"
              className={cx(
                'cal-day',
                selected.has(dateStr) && 'selected',
                dateStr === today && 'today',
                isDisabled(dateStr) && 'disabled',
              )}
              disabled={isDisabled(dateStr)}
              onClick={() => {
                if (!isDisabled(dateStr)) onToggle(dateStr);
              }}
            >
              {parseDateStr(dateStr).getDate()}
              {(counts.get(dateStr) ?? 0) > 0 && (
                <span className="cal-count">{counts.get(dateStr)}</span>
              )}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
