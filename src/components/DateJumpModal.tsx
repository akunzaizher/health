import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface DateJumpModalProps {
  isOpen: boolean;
  todayStr: string;
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  onClose: () => void;
}

type PickerPanel = 'calendar' | 'year' | 'month';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MIN_YEAR = 1970;
const YEARS_PER_PAGE = 12;

export const DateJumpModal: React.FC<DateJumpModalProps> = ({
  isOpen,
  todayStr,
  selectedDate,
  onSelectDate,
  onClose,
}) => {
  const [todayY, todayM] = todayStr.split('-').map(Number);
  const [selY, selM] = selectedDate.split('-').map(Number);

  const [viewYear, setViewYear] = useState(selY || todayY);
  const [viewMonth, setViewMonth] = useState(selM || todayM);
  const [panel, setPanel] = useState<PickerPanel>('calendar');
  // 年份分页的结束年（默认包含当前查看年份所在页，最新页以 todayY 封顶）
  const [yearPageEnd, setYearPageEnd] = useState(todayY);

  useEffect(() => {
    if (!isOpen) return;
    const [y, m] = selectedDate.split('-').map(Number);
    const validY = Number.isFinite(y) ? y : todayY;
    const validM = Number.isFinite(m) ? m : todayM;
    setViewYear(validY);
    setViewMonth(validM);
    setPanel('calendar');
    const offset = Math.max(0, Math.floor((todayY - validY) / YEARS_PER_PAGE));
    setYearPageEnd(todayY - offset * YEARS_PER_PAGE);
  }, [isOpen, selectedDate, todayY, todayM]);

  const yearPageList = useMemo(() => {
    const start = Math.max(MIN_YEAR, yearPageEnd - YEARS_PER_PAGE + 1);
    const list: number[] = [];
    for (let y = yearPageEnd; y >= start; y--) list.push(y);
    return list;
  }, [yearPageEnd]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= totalDays; day++) {
      const iso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ day, iso });
    }
    return cells;
  }, [viewYear, viewMonth]);

  if (!isOpen) return null;

  const isPrevDisabled = (() => {
    if (panel === 'year') return yearPageEnd - YEARS_PER_PAGE + 1 <= MIN_YEAR;
    if (panel === 'month') return viewYear <= MIN_YEAR;
    return viewYear <= MIN_YEAR && viewMonth <= 1;
  })();

  const isNextDisabled = (() => {
    if (panel === 'year') return yearPageEnd >= todayY;
    if (panel === 'month') return viewYear >= todayY;
    return viewYear > todayY || (viewYear === todayY && viewMonth >= todayM);
  })();

  const handlePrev = () => {
    if (isPrevDisabled) return;
    if (panel === 'year') {
      setYearPageEnd((end) => Math.max(MIN_YEAR + YEARS_PER_PAGE - 1, end - YEARS_PER_PAGE));
      return;
    }
    if (panel === 'month') {
      setViewYear((y) => Math.max(MIN_YEAR, y - 1));
      return;
    }
    if (viewMonth === 1) {
      setViewYear((y) => Math.max(MIN_YEAR, y - 1));
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNext = () => {
    if (isNextDisabled) return;
    if (panel === 'year') {
      setYearPageEnd((end) => Math.min(todayY, end + YEARS_PER_PAGE));
      return;
    }
    if (panel === 'month') {
      const nextY = Math.min(todayY, viewYear + 1);
      setViewYear(nextY);
      if (nextY === todayY && viewMonth > todayM) setViewMonth(todayM);
      return;
    }
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const toggleYearPanel = () => {
    if (panel === 'year') {
      setPanel('calendar');
      return;
    }
    const offset = Math.max(0, Math.floor((todayY - viewYear) / YEARS_PER_PAGE));
    setYearPageEnd(todayY - offset * YEARS_PER_PAGE);
    setPanel('year');
  };

  const toggleMonthPanel = () => {
    setPanel((p) => (p === 'month' ? 'calendar' : 'month'));
  };

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3.5 t-modal-glass">
        {/* 顶栏 */}
        <div
          className="flex items-center justify-between pb-2.5"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Calendar className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
            选择日期
          </span>
          <div className="flex items-center gap-1.5">
            {selectedDate !== todayStr && (
              <button
                type="button"
                onClick={() => {
                  onSelectDate(todayStr);
                  onClose();
                }}
                className="text-xs font-bold px-2.5 py-1 rounded-full t-pill-soft active:scale-95 transition"
              >
                回到今天
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 独立年份 & 月份双胶囊切换栏 */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handlePrev}
            disabled={isPrevDisabled}
            className="w-9 h-9 rounded-full t-card-muted flex items-center justify-center disabled:opacity-30 active:scale-95 transition shrink-0"
            aria-label={panel === 'year' ? '更早年份' : panel === 'month' ? '上一年' : '上个月'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5 p-1 rounded-full t-card-muted">
            <button
              type="button"
              onClick={toggleYearPanel}
              className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums inline-flex items-center gap-1 transition active:scale-95 ${
                panel === 'year' ? 't-btn-accent shadow-sm' : 'hover:opacity-100'
              }`}
            >
              <span>{viewYear} 年</span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${
                  panel === 'year' ? 'rotate-180' : 'opacity-55'
                }`}
              />
            </button>
            <button
              type="button"
              onClick={toggleMonthPanel}
              className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums inline-flex items-center gap-1 transition active:scale-95 ${
                panel === 'month' ? 't-btn-accent shadow-sm' : 'hover:opacity-100'
              }`}
            >
              <span>{viewMonth} 月</span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${
                  panel === 'month' ? 'rotate-180' : 'opacity-55'
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={handleNext}
            disabled={isNextDisabled}
            className="w-9 h-9 rounded-full t-card-muted flex items-center justify-center disabled:opacity-30 active:scale-95 transition shrink-0"
            aria-label={panel === 'year' ? '更近年份' : panel === 'month' ? '下一年' : '下个月'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* 固定高度内容视窗：日历 / 年份 / 月份三态独立切换，零跳动 */}
        <div className="min-h-[264px] flex flex-col justify-start">
          {panel === 'year' && (
            <div className="space-y-2.5 tabular-nums">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
                  选择年份（{yearPageList[yearPageList.length - 1]} – {yearPageList[0]}）
                </span>
                <button
                  type="button"
                  onClick={() => setPanel('calendar')}
                  className="text-[11px] font-semibold"
                  style={{ color: 'var(--t-accent)' }}
                >
                  返回日历
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {yearPageList.map((y) => {
                  const isCurrent = y === viewYear;
                  const isThisYear = y === todayY;
                  return (
                    <button
                      key={y}
                      type="button"
                      onClick={() => {
                        setViewYear(y);
                        if (y === todayY && viewMonth > todayM) {
                          setViewMonth(todayM);
                        }
                        // 选完年份自动流转至月份选择，一气呵成
                        setPanel('month');
                      }}
                      className={`h-12 rounded-2xl text-sm font-bold transition active:scale-95 flex flex-col items-center justify-center ${
                        isCurrent ? 't-btn-accent shadow-sm' : 't-card-muted'
                      }`}
                      style={
                        isThisYear && !isCurrent
                          ? { border: '1.5px solid var(--t-accent)' }
                          : undefined
                      }
                    >
                      <span>{y}</span>
                      {isThisYear && (
                        <span className="text-[9px] font-semibold opacity-75 leading-none mt-0.5">
                          今年
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {panel === 'month' && (
            <div className="space-y-2.5 tabular-nums">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
                  选择 {viewYear} 年月份
                </span>
                <button
                  type="button"
                  onClick={() => setPanel('calendar')}
                  className="text-[11px] font-semibold"
                  style={{ color: 'var(--t-accent)' }}
                >
                  返回日历
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {MONTHS.map((m) => {
                  const isFutureMonth = viewYear === todayY && m > todayM;
                  const isCurrent = m === viewMonth;
                  const isThisMonth = viewYear === todayY && m === todayM;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={isFutureMonth}
                      onClick={() => {
                        setViewMonth(m);
                        setPanel('calendar');
                      }}
                      className={`h-12 rounded-2xl text-sm font-bold transition flex flex-col items-center justify-center ${
                        isCurrent
                          ? 't-btn-accent shadow-sm'
                          : isFutureMonth
                            ? 't-card-muted opacity-25 cursor-not-allowed'
                            : 't-card-muted active:scale-95'
                      }`}
                      style={
                        isThisMonth && !isCurrent
                          ? { border: '1.5px solid var(--t-accent)' }
                          : undefined
                      }
                    >
                      <span>{m} 月</span>
                      {isThisMonth && (
                        <span className="text-[9px] font-semibold opacity-75 leading-none mt-0.5">
                          本月
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {panel === 'calendar' && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-7 text-center text-[11px] font-semibold opacity-60">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5 tabular-nums">
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} />;
                  const isSelected = cell.iso === selectedDate;
                  const isToday = cell.iso === todayStr;
                  const isFuture = cell.iso > todayStr;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={isFuture}
                      onClick={() => {
                        onSelectDate(cell.iso);
                        onClose();
                      }}
                      className={`h-9 rounded-xl text-xs font-bold transition flex items-center justify-center ${
                        isSelected
                          ? 't-btn-accent shadow-sm'
                          : isFuture
                            ? 'opacity-25 cursor-not-allowed'
                            : 't-card-muted active:scale-95'
                      }`}
                      style={
                        isToday && !isSelected
                          ? { border: '1.5px solid var(--t-accent)' }
                          : undefined
                      }
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
