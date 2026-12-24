import React from 'react';
import type { FoodItem, NutritionPer100g } from '../types/health';
import { resolveNutritionFacts } from '../utils/nutritionLabel';

interface NutritionFactsTableProps {
  item: FoodItem;
  per100g?: NutritionPer100g;
  compact?: boolean;
}

export const NutritionFactsTable: React.FC<NutritionFactsTableProps> = ({
  item,
  per100g,
  compact = false,
}) => {
  const facts = resolveNutritionFacts(item, per100g);
  const cellPad = compact ? 'px-2 py-1' : 'px-2.5 py-1.5';

  return (
    <div
      className="rounded-xl overflow-hidden tabular-nums"
      style={{
        backgroundColor: 'var(--t-card-bg)',
        border: '1px solid var(--t-border)',
      }}
    >
      <table className="w-full border-collapse text-left">
        <thead>
          <tr
            className="text-[10px] font-bold"
            style={{
              borderBottom: '1px solid var(--t-border)',
              color: 'var(--t-text-secondary)',
              backgroundColor: 'color-mix(in srgb, var(--t-card-muted) 65%, transparent)',
            }}
          >
            <th className={`${cellPad} font-bold`}>项目</th>
            <th className={`${cellPad} text-right font-bold`}>{facts.per100Label}</th>
            <th className={`${cellPad} text-right font-bold whitespace-nowrap`}>营养素参考值%</th>
          </tr>
        </thead>
        <tbody>
          {facts.rows.map((row, idx) => (
            <tr
              key={row.key}
              className="text-[11px]"
              style={
                idx < facts.rows.length - 1
                  ? { borderBottom: '1px solid color-mix(in srgb, var(--t-border) 62%, transparent)' }
                  : undefined
              }
            >
              <td
                className={`${cellPad} ${row.indent ? 'pl-4 font-medium' : 'font-semibold'}`}
                style={{
                  color: row.indent ? 'var(--t-text-secondary)' : 'var(--t-text-primary)',
                }}
              >
                {row.label}
              </td>
              <td
                className={`${cellPad} text-right font-semibold whitespace-nowrap`}
                style={{
                  color: row.indent ? 'var(--t-text-secondary)' : 'var(--t-text-primary)',
                }}
              >
                {row.amountText}
              </td>
              <td
                className={`${cellPad} text-right font-medium whitespace-nowrap`}
                style={{ color: 'var(--t-text-secondary)' }}
              >
                {row.nrvPctText}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
