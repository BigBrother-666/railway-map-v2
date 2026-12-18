import type { LineAxis } from './line/axis';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties, type RefObject } from 'react';
import { getConfig } from '../config';
import { useStore } from '../store/useStore';
import type { Line } from '../types';
import { buildLineAxis, locateTrainOnAxis, clamp, type Point2, type TrainMarker } from './line/axis';
import { measurerFor, truncateText, wrapText } from './line/labels';
export * from './line/axis';
export { truncateText, wrapText } from './line/labels';
export const DIAGRAM_PAD = 18;
const FOLD_RADIUS_MAX = 26;
const RING_RADIUS_MAX = 46;
const RING_WIDTH = 276;
const RING_SIDE_INSET = 94;
const RING_RADIUS = Math.min(RING_RADIUS_MAX, RING_WIDTH / 2 - RING_SIDE_INSET);
export const LABEL_EDGE_MARGIN = 2;
const LABEL_FONT_FAMILY = "system-ui, -apple-system, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif";

export function LineRouteDiagram({ line }: { line: Line }) {
  const geojson = useStore((s) => s.geojson);
  const graph = useStore((s) => s.graph);
  const trains = useStore((s) => s.trains);
  const focusTrain = useStore((s) => s.focusTrain);
  const stationAliases = useStore((s) => s.stationAliases);
  const cfg = getConfig().routeDiagram;
  const trainIcons = getConfig().trainIcons;
  const cardRef = useRef<HTMLDivElement>(null);
  const axis = geojson && graph ? buildLineAxis(line, geojson, graph) : null;
  const enOf = (name: string) => stationAliases[name] || undefined;
  const labelOverhang = axis
    ? stationLabelOverhang(axis, line.ring, enOf, minimumStationGap(cfg.minStationGapPx))
    : LABEL_OVERHANG;
  const { horizontal, available } = useDiagramSpace(cardRef, labelOverhang);
  if (!axis) return null;

  const markers = [...trains.values()]
    .map((train) => locateTrainOnAxis(train, line.id, axis, cfg.projectionThresholdBlocks))
    .filter((m): m is TrainMarker => m != null);

  const trainIconScale = clamp(cfg.trainIconScale, 0.25, 2);
  const trackWidth = clamp(cfg.trackWidthPx, 1, 20);
  const { folded, stationGap } = chooseLayout(
    line.ring,
    axis,
    available,
    cfg.minStationGapPx,
    cfg.maxStationGapPx,
    horizontal,
  );

  const Diagram = line.ring ? RingDiagram : folded ? FoldedDiagram : StraightDiagram;

  return (
    <div className="panel-section route-diagram-section">
      <div className="label">线路图</div>
      <div ref={cardRef} className={`route-diagram-card ${line.ring ? 'ring' : folded ? 'folded' : 'straight'}`}>
        <Diagram
          horizontal={horizontal}
          line={line}
          axis={axis}
          markers={markers}
          stationGap={stationGap}
          labelOverhang={labelOverhang}
          enOf={enOf}
          trainIconScale={trainIconScale}
          trackWidth={trackWidth}
          icons={trainIcons}
          onTrainClick={focusTrain}
        />
        {markers.length === 0 && <div className="route-diagram-empty">当前线路无运行中列车</div>}
      </div>
    </div>
  );
}

const LABEL_OVERHANG = 90;
const STRAIGHT_WIDTH = 260;
const STRAIGHT_LABEL_WIDTH = STRAIGHT_WIDTH / 2 - 13 - LABEL_EDGE_MARGIN;
const DRAWER_NAME_SIZE = 12;
const DRAWER_ALIAS_SIZE = 9;

function stationLabelOverhang(axis: LineAxis, ring: boolean, enOf: DiagramProps['enOf'], minGap: number) {
  const measureName = measurerFor(`600 ${DRAWER_NAME_SIZE}px ${LABEL_FONT_FAMILY}`, DRAWER_NAME_SIZE);
  const measureAlias = measurerFor(`500 ${DRAWER_ALIAS_SIZE}px ${LABEL_FONT_FAMILY}`, DRAWER_ALIAS_SIZE);
  const minTrackLength = Math.max(1, axis.intervalCount) * minGap;
  const { leftCount, rightCount } = ringSplit(axis.stations.length);
  const sideTop = DIAGRAM_PAD + RING_RADIUS;
  const sideBottom = sideTop + Math.max(1, Math.max(leftCount, rightCount) - 1) * minGap;
  return Math.ceil(axis.stations.reduce((overhang, station) => {
    const point = ring ? ringSidePoint(station.progress, axis.intervalCount, leftCount,
      RING_SIDE_INSET, RING_WIDTH - RING_SIDE_INSET, DIAGRAM_PAD, sideBottom + RING_RADIUS,
      RING_RADIUS, sideTop, sideBottom, minGap) : null;
    const rightInset = point?.z ?? DIAGRAM_PAD + station.progress * minTrackLength;
    const labelWidth = point
      ? Math.min(point.x, RING_WIDTH - point.x) - 13 - LABEL_EDGE_MARGIN
      : STRAIGHT_LABEL_WIDTH;
    const alias = enOf(station.name);
    const textWidth = Math.min(labelWidth, Math.max(measureName(station.name), alias ? measureAlias(alias) : 0));
    const labelHeight = DRAWER_NAME_SIZE + (alias ? DRAWER_ALIAS_SIZE : 0);
    const projectedWidth = (textWidth + labelHeight / 2) * Math.SQRT1_2 + LABEL_EDGE_MARGIN;
    return Math.max(overhang, projectedWidth - rightInset);
  }, 0));
}

const DrawerStationGap = createContext<number | null>(null);

export function DiagramCanvas({ horizontal, kind, width, height, stationGap = 32, labelOverhang = LABEL_OVERHANG, children }: {
  stationGap?: number;
  labelOverhang?: number;
  horizontal: boolean;
  kind: 'straight' | 'folded' | 'ring';
  width: number;
  height: number;
  children: ReactNode;
}) {
  const className = `route-diagram route-diagram-${kind}`;
  if (!horizontal) return <div className={className} style={{ width, height }}>{children}</div>;

  // 顺时针旋转后 (x, y) → (height - y, x)。直线下方没有站名，只留列车图标空间。
  const straight = kind === 'straight';
  const frameWidth = height + labelOverhang;
  const frameHeight = straight ? width / 2 + 28 : width;
  return (
    <div className="route-diagram-scroll">
      <div className="route-diagram-frame" style={{ width: frameWidth, height: frameHeight }}>
        <div className={className} style={{ width, height, left: height, top: 0 }}>
          <DrawerStationGap.Provider value={stationGap}>{children}</DrawerStationGap.Provider>
        </div>
      </div>
    </div>
  );
}

function StraightDiagram({
  horizontal,
  line,
  axis,
  markers,
  stationGap,
  labelOverhang,
  trainIconScale,
  trackWidth,
  icons,
  onTrainClick,
  enOf,
}: DiagramProps) {
  const topPad = DIAGRAM_PAD;
  const straightWidth = STRAIGHT_WIDTH;
  const xTrack = straightWidth / 2;
  const trackLength = Math.max(1, axis.intervalCount) * stationGap;
  const height = trackLength + topPad * 2;
  const yOf = (progress: number) => topPad + clamp(progress, 0, 1) * trackLength;

  return (
    <DiagramCanvas stationGap={stationGap} labelOverhang={labelOverhang} horizontal={horizontal} kind="straight" width={straightWidth} height={height}>
      <svg className="route-diagram-path-svg" viewBox={`0 0 ${straightWidth} ${height}`} aria-hidden="true">
        <line
          x1={xTrack}
          y1={topPad}
          x2={xTrack}
          y2={topPad + trackLength}
          stroke={line.color}
          strokeWidth={trackWidth}
          strokeLinecap="round"
        />
        <StationDots
          points={axis.stations.map((station) => ({
            point: { x: xTrack, z: yOf(station.progress) },
            key: station.name,
          }))}
        />
        {axis.stations.map((station, i) => {
          const y = yOf(station.progress);
          return (
            <StationLabel
              key={`${station.name}-${i}`}
              name={station.name}
              nameEn={enOf(station.name)}
              x={xTrack - 13}
              y={y}
              anchor="end"
              maxWidth={STRAIGHT_LABEL_WIDTH}
            />
          );
        })}
      </svg>
      {markers.map((marker) => (
        <TrainIcon
          key={marker.train.trainId}
          marker={marker}
          src={marker.train.express ? icons.express : icons.normal}
          scale={trainIconScale}
          onClick={onTrainClick}
          style={{ left: xTrack, top: yOf(marker.progress) }}
        />
      ))}
    </DiagramCanvas>
  );
}

function FoldedDiagram({
  horizontal,
  line,
  axis,
  markers,
  stationGap,
  trainIconScale,
  trackWidth,
  icons,
  onTrainClick,
  enOf,
}: DiagramProps) {
  const stationCount = axis.stations.length;
  const intervals = Math.max(1, axis.intervalCount);
  const { leftIntervals, rightIntervals } = foldSplit(stationCount);
  const foldedWidth = 260;
  const topPad = DIAGRAM_PAD;
  const bottomPad = DIAGRAM_PAD;
  const xLeft = 100;
  const xRight = 160;
  const top = topPad;
  const radius = foldRadius(stationGap);
  const sideTop = top + radius;
  const leftBottom = sideTop + leftIntervals * stationGap;
  const rightBottom = sideTop + rightIntervals * stationGap;
  const height = Math.max(leftBottom, rightBottom) + bottomPad;
  const pointOf = (progress: number) =>
    foldedPoint(progress, intervals, leftIntervals, xLeft, xRight, top, sideTop, leftBottom, stationGap, radius);
  const path = `M ${xLeft} ${leftBottom} L ${xLeft} ${sideTop} Q ${xLeft} ${top} ${xLeft + radius} ${top} L ${xRight - radius} ${top} Q ${xRight} ${top} ${xRight} ${sideTop} L ${xRight} ${rightBottom}`;

  return (
    <DiagramCanvas stationGap={stationGap} horizontal={horizontal} kind="folded" width={foldedWidth} height={height}>
      <svg className="route-diagram-path-svg" viewBox={`0 0 ${foldedWidth} ${height}`} aria-hidden="true">
        <path
          d={path}
          fill="none"
          stroke={line.color}
          strokeWidth={trackWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <StationDots
          points={axis.stations.map((station) => {
            const p = pointOf(station.progress);
            return { point: p, key: station.name };
          })}
        />
        {axis.stations.map((station, i) => {
          const p = pointOf(station.progress);
          const onRight = p.x > (xLeft + xRight) / 2;
          return (
            <StationLabel
              key={`${station.name}-${i}`}
              name={station.name}
              nameEn={enOf(station.name)}
              x={p.x + (onRight ? 13 : -13)}
              y={p.z}
              anchor={onRight ? 'start' : 'end'}
              maxWidth={onRight ? foldedWidth - p.x - 13 - LABEL_EDGE_MARGIN : p.x - 13 - LABEL_EDGE_MARGIN}
            />
          );
        })}
      </svg>
      {markers.map((marker) => {
        const p = pointOf(marker.progress);
        return (
          <TrainIcon
            key={marker.train.trainId}
            marker={marker}
            src={marker.train.express ? icons.express : icons.normal}
            scale={trainIconScale}
            onClick={onTrainClick}
            style={{ left: p.x, top: p.z }}
          />
        );
      })}
    </DiagramCanvas>
  );
}

function RingDiagram({
  horizontal,
  line,
  axis,
  markers,
  stationGap,
  labelOverhang,
  trainIconScale,
  trackWidth,
  icons,
  onTrainClick,
  enOf,
}: DiagramProps) {
  const outerWidth = RING_WIDTH;
  const pad = DIAGRAM_PAD;
  const xLeft = RING_SIDE_INSET;
  const xRight = outerWidth - RING_SIDE_INSET;
  const split = ringSplit(axis.stations.length);
  const rows = Math.max(split.leftCount, split.rightCount);
  const r = RING_RADIUS;
  const sideHeight = Math.max(1, (Math.max(2, rows) - 1) * stationGap);
  const trackHeight = sideHeight + r * 2;
  const outerHeight = trackHeight + pad * 2;
  const sideTop = pad + r;
  const sideBottom = pad + trackHeight - r;
  const pointOf = (progress: number) =>
    ringSidePoint(
      progress,
      axis.intervalCount,
      split.leftCount,
      xLeft,
      xRight,
      pad,
      pad + trackHeight,
      r,
      sideTop,
      sideBottom,
      stationGap,
    );

  return (
    <DiagramCanvas stationGap={stationGap} labelOverhang={labelOverhang} horizontal={horizontal} kind="ring" width={outerWidth} height={outerHeight}>
      <svg className="route-diagram-path-svg" viewBox={`0 0 ${outerWidth} ${outerHeight}`} aria-hidden="true">
        <rect
          x={xLeft}
          y={pad}
          width={xRight - xLeft}
          height={trackHeight}
          rx={r}
          ry={r}
          fill="none"
          stroke={line.color}
          strokeWidth={trackWidth}
        />
        <StationDots
          points={axis.stations.map((station) => {
            const p = pointOf(station.progress);
            return { point: p, key: station.name };
          })}
        />
        {axis.stations.map((station, i) => {
          const p = pointOf(station.progress);
          const onRight = p.x > outerWidth / 2;
          return (
            <StationLabel
              key={`${station.name}-${i}`}
              name={station.name}
              nameEn={enOf(station.name)}
              x={p.x + (onRight ? 13 : -13)}
              y={p.z}
              anchor={onRight ? 'start' : 'end'}
              maxWidth={onRight ? outerWidth - p.x - 13 - LABEL_EDGE_MARGIN : p.x - 13 - LABEL_EDGE_MARGIN}
              ring
            />
          );
        })}
      </svg>
      {markers.map((marker) => {
        const p = pointOf(marker.progress);
        return (
          <TrainIcon
            key={marker.train.trainId}
            marker={marker}
            src={marker.train.express ? icons.express : icons.normal}
            scale={trainIconScale}
            onClick={onTrainClick}
            style={{ left: p.x, top: p.z }}
          />
        );
      })}
    </DiagramCanvas>
  );
}

interface DiagramProps {
  horizontal: boolean;
  line: Line;
  axis: LineAxis;
  markers: TrainMarker[];
  stationGap: number;
  labelOverhang: number;
  trainIconScale: number;
  trackWidth: number;
  icons: { express: string; normal: string };
  onTrainClick: (id: string) => void;
  enOf: (name: string) => string | undefined;
}

/** 站名标签：中文名在上（超出 maxWidth 时自动换行）、别名（如有）在下（仅一行，超出以"…"截断），整体以 y 垂直居中。 */
export function StationLabel({
  name,
  nameEn,
  x,
  y,
  anchor,
  maxWidth,
  ring = false,
  muted = false,
}: {
  name: string;
  nameEn?: string;
  x: number;
  y: number;
  anchor: 'start' | 'end';
  maxWidth: number;
  ring?: boolean;
  /** 弱化显示（快速车路线中途站）：字号更小、颜色更暗。 */
  muted?: boolean;
}) {
  const className = `route-diagram-station-text${ring ? ' ring' : ''}${muted ? ' muted' : ''}`;
  const gap = useContext(DrawerStationGap);
  // 45° 时相邻标签的法向距离约为站距的 71%。双语标签共用这段空间。
  const scale = gap === null ? 1 : Math.min(1, gap / 32);
  const nameSize = gap === null ? (ring || muted ? 11 : 12) : (muted ? 11 : DRAWER_NAME_SIZE) * scale;
  const enSize = gap === null ? 9.5 : DRAWER_ALIAS_SIZE * scale;
  const measureName = measurerFor(`600 ${nameSize}px ${LABEL_FONT_FAMILY}`, nameSize);
  const names = gap === null ? wrapText(name, maxWidth, measureName) : [truncateText(name, maxWidth, measureName)];
  const lines = [
    ...names.map((text) => ({
      text,
      en: false,
      height: gap === null ? nameSize + 2 : nameSize,
    })),
    ...(nameEn
      ? [
          {
            text: truncateText(nameEn, maxWidth, measurerFor(`500 ${enSize}px ${LABEL_FONT_FAMILY}`, enSize)),
            en: true,
            height: gap === null ? 12 : enSize,
          },
        ]
      : []),
  ];
  const total = lines.reduce((sum, line) => sum + line.height, 0);
  let cursor = y - total / 2;

  return (
    <text style={{ transformOrigin: `${x}px ${y}px` }} className={className} textAnchor={anchor} dominantBaseline="middle">
      <title>{nameEn ? `${name}\n${nameEn}` : name}</title>
      {lines.map((line, i) => {
        const lineY = cursor + line.height / 2;
        cursor += line.height;
        return (
          <tspan
            key={i}
            className={line.en ? 'route-diagram-station-text-en' : undefined}
            style={{ fontSize: line.en ? enSize : nameSize }}
            lang={line.en ? 'en' : undefined}
            x={x}
            y={lineY}
          >
            {line.text}
          </tspan>
        );
      })}
    </text>
  );
}

/**
 * 底抽屉固定最小站距，不折叠。侧栏按可用长度选择布局与站间距：
 * - 环线：站间距按可用长度适配，限制在 [min, max]；
 * - 非环线：最小站间距直线展示仍放不下（会出现滚动条）则折叠为 n 形，
 *   折叠后的站间距同样按可用长度求最优值，限制在 [min, max]。
 * available 为 null（尚未测量）时按直线 + 最小间距渲染一帧。
 */
function minimumStationGap(px: number) {
  return clamp(Number.isFinite(px) ? px : 30, 20, 120);
}

export function chooseLayout(
  ring: boolean,
  axis: LineAxis,
  available: number | null,
  minGapPx: number,
  maxGapPx: number,
  horizontal = false,
): { folded: boolean; stationGap: number } {
  const minGap = minimumStationGap(minGapPx);
  const maxGap = horizontal
    ? Infinity
    : Math.max(minGap, Number.isFinite(maxGapPx) ? Math.min(maxGapPx, 200) : minGap);
  const fit = (space: number, intervals: number) =>
    available == null ? minGap : clamp(space / Math.max(1, intervals), minGap, maxGap);
  const avail = available ?? 0;

  if (ring) {
    const split = ringSplit(axis.stations.length);
    const rows = Math.max(2, split.leftCount, split.rightCount);
    const radius = horizontal ? RING_RADIUS : RING_RADIUS_MAX;
    return { folded: false, stationGap: fit(avail - DIAGRAM_PAD * 2 - radius * 2, rows - 1) };
  }

  const intervals = Math.max(1, axis.intervalCount);
  const straightMinLength = intervals * minGap + DIAGRAM_PAD * 2;
  const canFold = axis.stations.length >= 3;
  if (horizontal || available == null || straightMinLength <= available || !canFold) {
    return { folded: false, stationGap: fit(avail - DIAGRAM_PAD * 2, intervals) };
  }

  const { leftIntervals, rightIntervals } = foldSplit(axis.stations.length);
  const sideIntervals = Math.max(1, leftIntervals, rightIntervals);
  // 站间距不小于 minGap(>=20) 时折叠圆角恒为 FOLD_RADIUS_MAX
  return { folded: true, stationGap: fit(avail - DIAGRAM_PAD * 2 - FOLD_RADIUS_MAX, sideIntervals) };
}

function foldSplit(stationCount: number) {
  const leftCount = Math.ceil(stationCount / 2);
  return {
    leftCount,
    leftIntervals: Math.max(0, leftCount - 1),
    rightIntervals: Math.max(0, stationCount - leftCount - 1),
  };
}

function foldRadius(stationGap: number): number {
  return Math.min(FOLD_RADIUS_MAX, stationGap * 1.6);
}

/**
 * 底抽屉使用卡片内容宽度，扣除斜向站名留白。侧边栏测量线路图在不出现滚动条的前提下可占用的高度（px）：
 * 从图形顶部（按滚动容器未滚动时计算）到滚动容器可视区域底部，扣除卡片内图形下方的内容与容器底部内边距。
 * 按帧合并测量，避免提交布局后立即更新状态而形成同步更新循环。
 */
export function useDiagramSpace(cardRef: RefObject<HTMLDivElement>, labelOverhang = LABEL_OVERHANG) {
  const [space, setSpace] = useState<{ horizontal: boolean; available: number | null }>({
    horizontal: false, available: null,
  });
  const observed = useRef<{ el: Element | null; ro: ResizeObserver | null }>({ el: null, ro: null });
  const measureRef = useRef<() => void>(() => {});
  const measurementFrame = useRef<number | null>(null);

  function scheduleMeasurement() {
    if (measurementFrame.current !== null) return;
    measurementFrame.current = window.requestAnimationFrame(() => {
      measurementFrame.current = null;
      measureRef.current();
    });
  }

  measureRef.current = () => {
    const card = cardRef.current;
    const diagram = card?.firstElementChild as HTMLElement | null;
    if (!card || !diagram) return;
    const scroller = findScrollContainer(card);
    if (!scroller) return;
    const style = getComputedStyle(card);
    const horizontal = style.getPropertyValue('--panel-edge').trim() === 'bottom';
    const measured = horizontal
      ? card.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - labelOverhang
      : measureAvailable(card, diagram, scroller);
    const available = Number.isFinite(measured) ? measured : null;
    setSpace((prev) => {
      const sameSize = prev.available === available ||
        (!horizontal && prev.available !== null && available !== null && Math.abs(prev.available - available) < 1);
      return prev.horizontal === horizontal && sameSize ? prev : { horizontal, available };
    });

    if (observed.current.el !== scroller) {
      observed.current.ro?.disconnect();
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMeasurement) : null;
      ro?.observe(scroller);
      if (scroller.parentElement) ro?.observe(scroller.parentElement);
      observed.current = { el: scroller, ro };
    }
  };

  useLayoutEffect(scheduleMeasurement);

  useLayoutEffect(() => {
    const onResize = scheduleMeasurement;
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (measurementFrame.current !== null) {
        window.cancelAnimationFrame(measurementFrame.current);
        measurementFrame.current = null;
      }
      observed.current.ro?.disconnect();
      observed.current = { el: null, ro: null };
    };
  }, []);

  return space;
}

function findScrollContainer(el: HTMLElement): HTMLElement | null {
  for (let cur = el.parentElement; cur; cur = cur.parentElement) {
    const overflowY = getComputedStyle(cur).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return cur;
  }
  return null;
}

function measureAvailable(card: HTMLElement, diagram: HTMLElement, scroller: HTMLElement): number {
  const px = (v: string) => parseFloat(v) || 0;
  const scrollerStyle = getComputedStyle(scroller);
  const viewBottom =
    scroller.getBoundingClientRect().bottom - px(scrollerStyle.borderBottomWidth) - px(scrollerStyle.paddingBottom);
  const diagramRect = diagram.getBoundingClientRect();
  const diagramTop = diagramRect.top + scroller.scrollTop;
  const section = card.parentElement;
  const sectionMargin = section ? px(getComputedStyle(section).marginBottom) : 0;
  const trailing = card.getBoundingClientRect().bottom - diagramRect.bottom + sectionMargin;
  return viewBottom - diagramTop - trailing;
}

export function StationDots({ points }: { points: { point: Point2; key: string }[] }) {
  return (
    <>
      {points.map(({ point, key }, index) => (
        <circle key={`${key}-${index}`} className="route-diagram-dot-svg" cx={point.x} cy={point.z} r="8" />
      ))}
    </>
  );
}

export function TrainIcon({
  marker,
  src,
  scale,
  onClick,
  style,
}: {
  marker: TrainMarker;
  src: string;
  scale: number;
  onClick: (id: string) => void;
  style: CSSProperties;
}) {
  const label =
    marker.train.trainName && marker.train.trainName !== 'N/A' ? marker.train.trainName : marker.train.trainId;
  return (
    <img
      className="route-diagram-train"
      src={src}
      alt=""
      title={label}
      role="button"
      tabIndex={0}
      onClick={() => onClick(marker.train.trainId)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick(marker.train.trainId);
        }
      }}
      style={{
        ...style,
        transform: `translate(-50%, -50%) rotate(calc(${Number(marker.train.head.yaw ?? 0)}deg + var(--diagram-icon-correction, 0deg))) scale(${scale})`,
      }}
    />
  );
}

function foldedPoint(
  progress: number,
  intervals: number,
  leftIntervals: number,
  xLeft: number,
  xRight: number,
  top: number,
  sideTop: number,
  leftBottom: number,
  stationGap: number,
  radius: number,
): Point2 {
  const step = clamp(progress, 0, 1) * intervals;
  if (step <= leftIntervals) {
    return { x: xLeft, z: leftBottom - step * stationGap };
  }
  if (step <= leftIntervals + 1) {
    const local = step - leftIntervals;
    return roundedRectHorizontalPoint(1 - local, xLeft, xRight, top, sideTop, radius, false);
  }
  return { x: xRight, z: sideTop + (step - leftIntervals - 1) * stationGap };
}

function ringSplit(stationCount: number): { leftCount: number; rightCount: number } {
  const leftCount = Math.ceil(stationCount / 2);
  return { leftCount, rightCount: Math.max(0, stationCount - leftCount) };
}

function ringSidePoint(
  progress: number,
  intervalCount: number,
  leftCount: number,
  xLeft: number,
  xRight: number,
  top: number,
  bottom: number,
  radius: number,
  sideTop: number,
  sideBottom: number,
  stationGap: number,
): Point2 {
  const intervals = Math.max(1, intervalCount);
  const rightCount = Math.max(0, intervals - leftCount);
  const leftIntervals = Math.max(0, leftCount - 1);
  const rightIntervals = Math.max(0, rightCount - 1);
  const step = clamp(progress, 0, 1) * intervals;
  if (step <= leftIntervals) {
    return { x: xLeft, z: sideTop + step * stationGap };
  }
  if (step <= leftIntervals + 1) {
    const local = step - leftIntervals;
    return roundedRectHorizontalPoint(local, xLeft, xRight, bottom, sideBottom, radius, true);
  }
  if (step <= leftIntervals + 1 + rightIntervals) {
    return { x: xRight, z: sideBottom - (step - leftIntervals - 1) * stationGap };
  }
  const local = step - leftIntervals - 1 - rightIntervals;
  return roundedRectHorizontalPoint(local, xLeft, xRight, top, sideTop, radius, false);
}

function roundedRectHorizontalPoint(
  local: number,
  xLeft: number,
  xRight: number,
  edgeY: number,
  sideY: number,
  radius: number,
  bottom: boolean,
): Point2 {
  const r = Math.max(0, radius);
  const horizontal = Math.max(0, xRight - xLeft - r * 2);
  const arc = (Math.PI * r) / 2;
  const total = arc * 2 + horizontal;
  let d = clamp(local, 0, 1) * total;

  if (d <= arc) {
    const t = arc > 0 ? d / arc : 1;
    const start = bottom ? Math.PI : 0;
    const end = bottom ? Math.PI / 2 : -Math.PI / 2;
    return arcPoint(bottom ? xLeft + r : xRight - r, sideY, r, start, end, t);
  }
  d -= arc;
  if (d <= horizontal) {
    const x = bottom ? xLeft + r + d : xRight - r - d;
    return { x, z: edgeY };
  }
  d -= horizontal;
  const t = arc > 0 ? d / arc : 1;
  const start = bottom ? Math.PI / 2 : -Math.PI / 2;
  const end = bottom ? 0 : -Math.PI;
  return arcPoint(bottom ? xRight - r : xLeft + r, sideY, r, start, end, t);
}

function arcPoint(cx: number, cy: number, radius: number, start: number, end: number, t: number): Point2 {
  const angle = start + (end - start) * t;
  return { x: cx + Math.cos(angle) * radius, z: cy + Math.sin(angle) * radius };
}
