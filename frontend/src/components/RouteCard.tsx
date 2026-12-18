import { ArrowDownToLine } from 'lucide-react';
import { Action } from './ui/Controls';
import { useState } from 'react';
import type { MouseEventHandler } from 'react';
import { useStore } from '../store/useStore';
import type { RoutePath, StationStep } from '../types';
import { getConfig } from '../config.ts';
import { usePurchase } from './route/usePurchase';

export function RouteCard({ path, index }: { path: RoutePath; index: number }) {
  const selected = useStore((s) => s.selectedRouteIndex === index);
  const selectRoute = useStore((s) => s.selectRoute);
  const lines = useStore((s) => s.lines);
  const [expanded, setExpanded] = useState(false);
  const lineColor = (lineId?: string) => lines.find((l) => l.id === lineId)?.color ?? '#8a90a0';

  const { busy, canPurchase, purchaseHint, purchase } = usePurchase(path);

  return (
    <article className={`route-card ${selected ? 'selected' : ''}`} onClick={() => selectRoute(index)}>
      <div className="route-card-head">
        <span className="route-rank">
          路线 {index + 1}
          {path.kind === 'through' && <span className="route-badge">联程票</span>}
        </span>
        <div className="route-metrics">
          <span className="route-distance">{path.distance.toFixed(2)} km</span>
          <span className="route-price">
            {path.estimatedFare.toFixed(2)} {getConfig().currencyName}
          </span>
        </div>
      </div>

      {path.kind === 'through' && path.journey ? (
        <ThroughSteps
          journey={path.journey}
          expanded={expanded}
          onToggle={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          lineColor={lineColor}
        />
      ) : (
        <StationSteps
          path={path}
          expanded={expanded}
          onToggle={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          lineColor={lineColor}
        />
      )}

      <div className="route-info">
        {path.kind === 'through' && path.journey ? (
          <span>
            需换乘 {path.journey.transferStations.length} 次 · 共 {path.journey.legs.length} 张票
          </span>
        ) : (
          <span>共 {path.stations.length} 站</span>
        )}
      </div>

      {path.fareDetails && path.fareDetails.length > 0 && (
        <details className="fare-details" onClick={(e) => e.stopPropagation()}>
          <summary>票价详情</summary>
          {path.fareDetails.map((d) => (
            <div key={d.systemId} className="fare-row">
              <span>{d.systemName}</span>
              <span>{d.distance.toFixed(2)} km</span>
              <span>
                {d.price.toFixed(2)} {getConfig().currencyName}
              </span>
            </div>
          ))}
        </details>
      )}

      <div className="route-actions" title={purchaseHint}>
        <Action
          className="btn primary"
          disabled={!canPurchase || busy}
          onClick={(e) => {
            e.stopPropagation();
            purchase();
          }}
        >
          {busy ? '购票中...' : '购票'}
        </Action>
      </div>
    </article>
  );
}

function StationSteps({
  path,
  expanded,
  onToggle,
  lineColor,
}: {
  path: RoutePath;
  expanded: boolean;
  onToggle: MouseEventHandler<HTMLButtonElement>;
  lineColor: (lineId?: string) => string;
}) {
  const steps: StationStep[] = path.stationSteps?.length
    ? path.stationSteps
    : path.stations.map((stationName) => ({ stationName }));
  const start = steps[0];
  const end = steps[steps.length - 1];
  const middle = steps.slice(1, -1);
  const compactMiddle = middle.length > 2 && !expanded ? middle.slice(0, 2) : middle;
  const omitted = middle.length - compactMiddle.length;

  return (
    <div className="route-stations">
      {start && <StationRow step={start} role="start" lineColor={lineColor} />}
      {middle.length > 0 && (
        <div className="station-path">
          {compactMiddle.map((step, i) => (
            <StationRow key={`${step.stationName}-${i}`} step={step} role="middle" lineColor={lineColor} />
          ))}
          {(omitted > 0 || expanded) && middle.length > 2 && (
            <button className="route-collapse" onClick={onToggle}>
              {expanded ? '收起' : `+${omitted} 站`}
            </button>
          )}
        </div>
      )}
      {end && end !== start && <StationRow step={end} role="end" lineColor={lineColor} />}
    </div>
  );
}

/**
 * 联程票换乘提示文案：首段终点站与次段起点站同名时为「在 X 换乘」；
 * 不同名（站组内换乘）时为「在 X 换乘 Y」，X 为下车站、Y 为上车站。
 */
function transferText(journey: NonNullable<RoutePath['journey']>, i: number): string {
  const arriveStations = journey.legs[i]?.stations ?? [];
  const arrive = arriveStations[arriveStations.length - 1] ?? journey.transferStations[i];
  const depart = journey.legs[i + 1]?.stations[0] ?? arrive;
  return arrive === depart ? `在 ${arrive} 换乘` : `在 ${arrive} 前往 ${depart} 换乘 `;
}

/** 联程票：分段展示各段站序，段间插入「在 X 换乘」（站组换乘时「在 X 换乘 Y」）分隔行。 */
function ThroughSteps({
  journey,
  expanded,
  onToggle,
  lineColor,
}: {
  journey: NonNullable<RoutePath['journey']>;
  expanded: boolean;
  onToggle: MouseEventHandler<HTMLButtonElement>;
  lineColor: (lineId?: string) => string;
}) {
  return (
    <div className="route-through">
      {journey.legs.map((leg, i) => (
        <div key={i} className="through-leg">
          <div className="through-leg-head">
            第 {i + 1} 段 · {leg.distance.toFixed(2)} km · {leg.estimatedFare.toFixed(2)} {getConfig().currencyName}
          </div>
          <StationSteps path={leg} expanded={expanded} onToggle={onToggle} lineColor={lineColor} />
          {i < journey.transferStations.length && (
            <div className="through-transfer">
              <ArrowDownToLine size={14} aria-hidden /> {transferText(journey, i)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function StationRow({
  step,
  role,
  lineColor,
}: {
  step: StationStep;
  role: 'start' | 'middle' | 'end';
  lineColor: (lineId?: string) => string;
}) {
  const color = role === 'start' ? '#4ade80' : role === 'end' ? '#ef4444' : lineColor(step.departLineId);
  return (
    <div className={`station-item ${role}-station`}>
      <span className="route-station-dot" style={{ background: color }} />
      <span className="station-name">{step.stationName}</span>
    </div>
  );
}
