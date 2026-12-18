import { BarChart, Bar, CartesianGrid, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts';
import type { DayValue } from './types';

function dayLabel(ms: number) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

const round = (value: number) => Math.round(value * 100) / 100;

export function DailyBars({ data, unit, label }: { data: DayValue[]; unit: string; label: string }) {
  if (!data.length) return null;
  const total = round(data.reduce((sum, item) => sum + item.value, 0));
  return (
    <figure className="c-chart" aria-label={`${label}，合计 ${total} ${unit}`}>
      <div className="c-chart-tip">
        合计 {total} {unit}
      </div>
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={data} barCategoryGap="18%">
          <CartesianGrid vertical={false} stroke="var(--c-border)" strokeDasharray="3 3" />
          <XAxis dataKey="day" tickFormatter={dayLabel} fontSize={11} stroke="var(--c-muted)" />
          <YAxis tickFormatter={(v) => String(round(v))} width={48} fontSize={11} stroke="var(--c-muted)" />
          <Tooltip
            labelFormatter={(day) => dayLabel(Number(day))}
            formatter={(v) => [round(Number(v)) + ' ' + unit, label]}
            cursor={{ fill: 'var(--c-panel-2)' }}
            contentStyle={{ background: 'var(--c-panel)', borderColor: 'var(--c-border)' }}
          />
          <Bar dataKey="value" isAnimationActive={false} fill="var(--c-accent)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
