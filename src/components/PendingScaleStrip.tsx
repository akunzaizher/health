import React from 'react';
import { X } from 'lucide-react';
import type { PendingScaleReading } from '../types/health';

interface PendingScaleStripProps {
  readings: PendingScaleReading[];
  onDelete: (readingId: string) => void;
  onAssign: (reading: PendingScaleReading) => void;
  compact?: boolean;
}

function formatPendingTimestamp(reading: PendingScaleReading): string {
  if (reading.date && /^\d{4}-\d{2}-\d{2}$/.test(reading.date)) {
    const mmdd = `${reading.date.slice(5, 7)}.${reading.date.slice(8, 10)}`;
    return `${mmdd} ${reading.time}`;
  }
  return reading.time;
}

export const PendingScaleStrip: React.FC<PendingScaleStripProps> = ({
  readings,
  onDelete,
  onAssign,
  compact = false,
}) => {
  if (readings.length === 0) return null;

  return (
    <div
      className="space-y-2 tabular-nums"
      data-no-page-swipe="true"
      data-no-trends-swipe="true"
    >
      <div className="flex items-center justify-between px-0.5">
        <span className="text-xs font-extrabold">待分配数据</span>
        <span className="text-[11px] font-bold opacity-60">{readings.length} 条</span>
      </div>

      <div
        className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5 pt-1 -mx-0.5 px-0.5 no-scrollbar"
        data-no-page-swipe="true"
        data-no-trends-swipe="true"
      >
        {readings.map((reading) => (
          <div
            key={reading.id}
            className={`relative shrink-0 t-card rounded-2xl flex items-center justify-between gap-3 ${
              compact ? 'px-3 py-2.5 min-w-[168px]' : 'px-3.5 py-3 min-w-[186px]'
            }`}
          >
            <button
              type="button"
              onClick={() => onDelete(reading.id)}
              aria-label="删除待分配记录"
              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center shadow-sm active:scale-90 transition"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-text-primary) 42%, transparent)',
                color: '#FFFFFF',
              }}
            >
              <X className="w-3 h-3" strokeWidth={2.5} />
            </button>

            <div className="min-w-0 space-y-0.5">
              <div className="text-[13px] font-extrabold whitespace-nowrap">
                体重 {reading.weightKg.toFixed(2)}kg
              </div>
              <div className="text-[10px] opacity-55 whitespace-nowrap">
                {formatPendingTimestamp(reading)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAssign(reading)}
              className="text-xs font-extrabold shrink-0 px-2 py-1 rounded-full active:scale-95 transition"
              style={{ color: 'var(--t-accent)' }}
            >
              分配
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
