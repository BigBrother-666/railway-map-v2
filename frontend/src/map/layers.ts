import maplibregl from 'maplibre-gl';
import type { ResolvedTheme } from '../theme';
import { getConfig } from '../config';
export const SRC_LINES = 'lines';
export const SRC_STATIONS = 'stations';
export const SRC_TRAINS = 'trains';
export const SRC_ENDPOINTS = 'route-endpoints';
export const SRC_HISTORY = 'history-route';
export const SRC_HEAT = 'heat-segments';
export const SRC_WORLD_TILES = 'world-tiles';
export const LAYER_WORLD_TILES = 'world-tiles-layer';
/** 地图画布与界面使用协调的暖灰浅色底，淡化线路混向当前背景。 */
export const MAP_COLORS = {
  dark: { background: '#000000', text: '#eaeaea', station: '#ffffff', stroke: '#222222' },
  light: { background: '#e8e5dc', text: '#303a3b', station: '#faf5e8', stroke: '#4b5552' },
};
export function installLayers(map: maplibregl.Map, theme: ResolvedTheme) {
  if (map.getSource(SRC_LINES)) return;
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  // GeoJSON source 会在内部按瓦片切分：默认 tolerance(0.375) 的简化会在高缩放抹掉细短线段，
  // 默认 maxzoom(18) 之上靠 overzoom 拉伸、落在瓦片 buffer 外的短段会被裁掉——
  // 表现为「放大到一定级别少量线段消失、缩小又出现」。故对线路关闭简化并抬高 maxzoom + 加大 buffer。
  map.addSource(SRC_LINES, { type: 'geojson', data: empty, tolerance: 0, maxzoom: 24, buffer: 512 });
  map.addSource(SRC_STATIONS, { type: 'geojson', data: empty, maxzoom: 24, buffer: 512 });
  map.addSource(SRC_TRAINS, { type: 'geojson', data: empty });
  map.addSource(SRC_ENDPOINTS, { type: 'geojson', data: empty });
  map.addSource(SRC_HISTORY, { type: 'geojson', data: empty, tolerance: 0, maxzoom: 24, buffer: 512 });

  // 线路（按 layer 排序叠层；color 来自属性；固定像素线宽，不随 zoom / 坐标缩放变）
  map.addLayer({
    id: 'lines-layer',
    type: 'line',
    source: SRC_LINES,
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'layer'] },
    paint: {
      'line-color': ['coalesce', ['get', 'color'], '#888888'],
      'line-width': getConfig().mapStyle.lineWidth,
      'line-opacity': getConfig().mapStyle.lineOpacity,
    },
  });
  // 高亮路线：复用 lines source，按 edge id 过滤，用线路本身颜色、更粗（问题 2）
  map.addLayer({
    id: 'lines-highlight',
    type: 'line',
    source: SRC_LINES,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['coalesce', ['get', 'color'], '#888888'],
      'line-width': getConfig().mapStyle.highlightWidth,
    },
    filter: ['==', ['get', 'id'], '__none__'],
  });
  // 乘车历史坐标快照（geojson 已无法还原历史路线时使用），样式与 lines-highlight 一致
  map.addLayer({
    id: 'history-route-layer',
    type: 'line',
    source: SRC_HISTORY,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['coalesce', ['get', 'color'], '#888888'],
      'line-width': getConfig().mapStyle.highlightWidth,
    },
  });
  // 车站圆点（固定像素半径）；高亮线路时非高亮车站按 dim 标记淡化（透明度取 config.dimOpacity）。
  map.addSource(SRC_HEAT, { type: 'geojson', data: empty, tolerance: 0, maxzoom: 24, buffer: 512 });
  map.addLayer({
    id: 'heat-lines', type: 'line', source: SRC_HEAT,
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'layer'] },
    paint: {
      'line-width': getConfig().mapStyle.lineWidth,
      'line-color': ['interpolate', ['linear'], ['get', 'strength'], 0, '#fcae91', 0.5, '#ef3b2c', 1, '#a50f15'],
    },
  });
  const dim = getConfig().mapStyle.dimOpacity;
  const stationOpacity: maplibregl.DataDrivenPropertyValueSpecification<number> = ['case', ['get', 'dim'], dim, 1];
  map.addLayer({
    id: 'stations-layer',
    type: 'circle',
    source: SRC_STATIONS,
    paint: {
      'circle-radius': getConfig().mapStyle.stationRadius,
      'circle-color': MAP_COLORS[theme].station,
      'circle-stroke-color': MAP_COLORS[theme].stroke,
      'circle-stroke-width': getConfig().mapStyle.stationStrokeWidth,
      'circle-opacity': stationOpacity,
      'circle-stroke-opacity': stationOpacity,
    },
  });
  // 车站名
  map.addLayer({
    id: 'stations-label',
    type: 'symbol',
    source: SRC_STATIONS,
    layout: {
      'text-field': stationLabelField(),
      'text-size': getConfig().mapStyle.stationTextSize,
      'text-justify': 'center',
      'text-offset': [0, 0.6],
      'text-anchor': 'top',
      // 碰撞优先级：sort-key 小者优先占位。非淡化（高亮线路上）站名给 0，淡化站名给 1，
      // 使同名的高亮 label 抢占、透明 label 让位，避免高亮站名被透明副本盖成透明。
      'symbol-sort-key': ['case', ['get', 'dim'], 1, 0],
    },
    paint: {
      'text-color': MAP_COLORS[theme].text,
      'text-halo-color': MAP_COLORS[theme].background,
      'text-halo-width': 1.2,
      'text-opacity': stationOpacity,
    },
  });
  map.addLayer({
    id: 'route-endpoints-layer',
    type: 'circle',
    source: SRC_ENDPOINTS,
    paint: {
      'circle-radius': getConfig().mapStyle.stationRadius + 2,
      'circle-color': ['case', ['==', ['get', 'role'], 'start'], '#2fbf71', '#ef4444'],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  });
  // 列车：可配置图标（直达 / 普通各一），按 express 选用
  registerTrainIcons(map);
  map.addLayer({
    id: 'trains-layer',
    type: 'symbol',
    source: SRC_TRAINS,
    layout: {
      'icon-image': ['case', ['get', 'express'], 'train-express', 'train-normal'],
      'icon-size': getConfig().mapStyle.trainIconSize,
      'icon-allow-overlap': true,
      'icon-rotate': ['get', 'yaw'],
      'icon-rotation-alignment': 'map',
    },
  });
}

/** 注册列车图标（SVG/PNG → ImageBitmap → map.addImage）。 */
function registerTrainIcons(map: maplibregl.Map) {
  const load = (name: string, url: string) => {
    const img = new Image();
    img.onload = () => {
      if (!map.hasImage(name)) map.addImage(name, img);
    };
    img.src = url;
  };
  load('train-express', getConfig().trainIcons.express);
  load('train-normal', getConfig().trainIcons.normal);
}

/** 车站图层 symbol layout 的类型（maplibre 未单独导出 SymbolLayerSpecification）。 */
type SymbolLayout = NonNullable<Extract<maplibregl.LayerSpecification, { type: 'symbol' }>['layout']>;

/**
 * 车站名 text-field 表达式：有别名时第一行中文、第二行英文（按 stationEnTextSize / stationTextSize 缩放）；
 * 无别名（缺失或空串）时只显示中文名，避免多出一行空白。
 */
function stationLabelField(): SymbolLayout['text-field'] {
  const { stationTextSize, stationEnTextSize } = getConfig().mapStyle;
  const enScale = stationTextSize > 0 ? stationEnTextSize / stationTextSize : 1;
  return [
    'case',
    ['all', ['has', 'nameEn'], ['!=', ['to-string', ['get', 'nameEn']], '']],
    [
      'format',
      ['to-string', ['get', 'name']],
      {},
      '\n',
      {},
      ['to-string', ['get', 'nameEn']],
      { 'font-scale': enScale },
    ],
    ['get', 'name'],
  ] as SymbolLayout['text-field'];
}
