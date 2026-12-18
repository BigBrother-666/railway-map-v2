import type { SettingsSection } from '../types';

type FieldType = 'text' | 'number' | 'color' | 'image' | 'textarea';

export interface FieldDef {
  path: string; // 点分路径，如 mapStyle.lineWidth
  label: string;
  type: FieldType;
  help?: string;
  step?: number;
  min?: number;
  max?: number;
  /** 数值输入清空时传 ''（由调用方视为「未配置」），而不是 0。 */
  optional?: boolean;
}

export interface GroupDef {
  title: string;
  desc?: string;
  fields: FieldDef[];
}

export const FRONTEND_GROUPS: GroupDef[] = [
  {
    title: '基础',
    fields: [
      { path: 'currencyName', label: '货币名称', type: 'text', help: '票价展示使用的货币名称' },
      { path: 'themeColor', label: '主题色', type: 'color', help: '地图页按钮、高亮等强调色' },
      {
        path: 'defaultPricePerKm',
        label: '默认每公里价格',
        type: 'number',
        step: 0.01,
        min: 0,
        help: '铁路系统未设置单价时用于估算票价',
      },
      {
        path: 'defaultWorld',
        label: '默认世界',
        type: 'text',
        help: '必须是「世界底图」中已配置的世界，或外部地图来源中自动发现的世界',
      },
      { path: 'avatarUrlTemplate', label: '头像 URL 模板', type: 'text', help: '{player} 替换为玩家名或 UUID' },
      { path: 'routeSearchTimeoutMs', label: '路线查询超时（毫秒）', type: 'number', step: 500, min: 0 },
      { path: 'realtimeWsPath', label: '实时列车 WebSocket 路径', type: 'text', help: '一般无需修改' },
    ],
  },
  {
    title: '地图样式',
    fields: [
      { path: 'mapStyle.lineWidth', label: '线路宽度', type: 'number', step: 0.5, min: 0 },
      { path: 'mapStyle.highlightWidth', label: '高亮线路宽度', type: 'number', step: 0.5, min: 0 },
      { path: 'mapStyle.lineOpacity', label: '线路不透明度', type: 'number', step: 0.05, min: 0, max: 1 },
      { path: 'mapStyle.dimOpacity', label: '非高亮线路不透明度', type: 'number', step: 0.05, min: 0, max: 1 },
      { path: 'mapStyle.stationRadius', label: '车站半径', type: 'number', step: 0.5, min: 0 },
      { path: 'mapStyle.stationStrokeWidth', label: '车站描边宽度', type: 'number', step: 0.5, min: 0 },
      { path: 'mapStyle.stationTextSize', label: '车站字号', type: 'number', step: 1, min: 0 },
      { path: 'mapStyle.stationEnTextSize', label: '车站别名字号', type: 'number', step: 1, min: 0 },
      { path: 'mapStyle.stationMergePixelDistance', label: '车站合并像素距离', type: 'number', step: 1, min: 0 },
      { path: 'mapStyle.trainIconSize', label: '列车图标大小', type: 'number', step: 0.05, min: 0 },
      { path: 'mapStyle.trainFocusZoom', label: '聚焦列车时缩放级别', type: 'number', step: 0.5, min: 0 },
    ],
  },
  {
    title: '侧栏路线图',
    fields: [
      {
        path: 'routeDiagram.projectionThresholdBlocks',
        label: '列车投影最大距离（方块）',
        type: 'number',
        step: 1,
        min: 0,
      },
      { path: 'routeDiagram.minStationGapPx', label: '最小站距（px）', type: 'number', step: 1, min: 0 },
      { path: 'routeDiagram.maxStationGapPx', label: '最大站距（px）', type: 'number', step: 1, min: 0 },
      { path: 'routeDiagram.trackWidthPx', label: '线条粗细（px）', type: 'number', step: 1, min: 0 },
      { path: 'routeDiagram.trainIconScale', label: '列车图标缩放', type: 'number', step: 0.1, min: 0 },
      { path: 'routeDiagram.trainClusterProgress', label: '列车错开阈值', type: 'number', step: 0.005, min: 0 },
      { path: 'routeDiagram.expressMinHeightPx', label: '快速车竖线最小高度（px）', type: 'number', step: 10, min: 0 },
      {
        path: 'routeDiagram.expressGradientBlendRatio',
        label: '快速车颜色渐变比例',
        type: 'number',
        step: 0.01,
        min: 0,
        max: 0.5,
      },
    ],
  },
  {
    title: '图标',
    fields: [
      { path: 'trainIcons.express', label: '快速车图标', type: 'image', help: 'data:、http(s): 或静态资源 URL' },
      { path: 'trainIcons.normal', label: '普通车图标', type: 'image' },
      { path: 'defaultSystemLogo', label: '默认铁路系统图标', type: 'image', help: '系统没有 Logo 时使用' },
    ],
  },
];

export const ROUTE_GROUPS: GroupDef[] = [
  {
    title: '寻路与排序',
    desc: '后端路线 / 车票查询参数，与游戏内购票菜单的 search.* 对齐。保存后立即生效并清空查询缓存。',
    fields: [
      { path: 'queryRateLimitPerSecond', label: '每玩家每秒查询次数上限', type: 'number', step: 1, min: 0 },
      { path: 'maxDistanceResults', label: '「距离最近」结果条数', type: 'number', step: 1, help: '≤0 表示不限制' },
      { path: 'maxPriceResults', label: '「票价最低」结果条数', type: 'number', step: 1, help: '≤0 表示不限制' },
      { path: 'searchWeightDistance', label: '距离权重', type: 'number', step: 0.05, min: 0, max: 1 },
      { path: 'searchWeightPrice', label: '票价权重', type: 'number', step: 0.05, min: 0, max: 1 },
      { path: 'minDirectResults', label: '至少保留直达条数', type: 'number', step: 1, help: '≤0 不兜底' },
      { path: 'maxTransferResults', label: '联程票最多条数', type: 'number', step: 1, help: '≤0 不限制' },
      { path: 'transferMinImprovement', label: '联程票最低改善比例', type: 'number', step: 0.05, min: 0, max: 1 },
      { path: 'computeTimeoutMs', label: '单次计算超时（毫秒）', type: 'number', step: 1000, min: 0 },
    ],
  },
];

export const PLUGIN_GROUPS: GroupDef[] = [
  {
    title: '插件链路',
    desc: '后端与游戏插件之间的心跳与回执等待参数。保存后立即生效（心跳间隔从下一次 ping 起生效）。',
    fields: [
      {
        path: 'heartbeatSeconds',
        label: '心跳间隔（秒）',
        type: 'number',
        step: 1,
        min: 0,
        help: '后端向插件发送 ping 的间隔',
      },
      {
        path: 'purchaseTimeoutSeconds',
        label: '购票回执超时（秒）',
        type: 'number',
        step: 1,
        min: 0,
        help: '等待插件扣款 / 出票回执',
      },
      {
        path: 'purchaseMinIntervalSeconds',
        label: '购票最小间隔（秒）',
        type: 'number',
        step: 1,
        min: 0,
        help: '同一玩家两次购票的最小间隔',
      },
      {
        path: 'configTimeoutSeconds',
        label: '配置回执超时（秒）',
        type: 'number',
        step: 1,
        min: 0,
        help: '个人中心编辑系统 / 线路 / 车站时等待插件写入',
      },
    ],
  },
];

export const REALTIME_GROUPS: GroupDef[] = [
  {
    title: '实时列车',
    desc: '实时列车推送参数。保存后立即生效；发送缓冲只影响之后新建立的连接。',
    fields: [
      {
        path: 'trainTimeoutSeconds',
        label: '列车消失超时（秒）',
        type: 'number',
        step: 1,
        min: 0,
        help: '超过该时长未更新的列车从地图移除',
      },
      {
        path: 'clientSendBuffer',
        label: '每连接发送缓冲（帧）',
        type: 'number',
        step: 1,
        min: 0,
        max: 4096,
        help: '满时丢弃最旧帧',
      },
    ],
  },
];

export const TILES_GROUPS: GroupDef[] = [
  {
    title: '外部地图瓦片代理与缓存',
    desc: '外部地图的瓦片经后端代理（上游一般不允许跨域），并缓存在后端内存中。保存后立即生效；来源列表变化时清空缓存并重新读取世界列表。',
    fields: [
      {
        path: 'cacheMaxMb',
        label: '缓存上限（MB）',
        type: 'number',
        step: 16,
        min: 0,
        max: 4096,
        help: '后端内存中瓦片缓存的总大小（含合成的瓦片）',
      },
      {
        path: 'cacheTtlSeconds',
        label: '上游瓦片缓存有效期（秒）',
        type: 'number',
        step: 60,
        min: 0,
        help: '过期后先返回旧瓦片、后台重新拉取，地图更新才会显示',
      },
      {
        path: 'synthCacheTtlSeconds',
        label: '合成瓦片缓存有效期（秒）',
        type: 'number',
        step: 600,
        min: 0,
        help: '合成瓦片重新生成代价高，宜设得较长',
      },
      {
        path: 'blankCacheTtlSeconds',
        label: '空白瓦片缓存有效期（秒）',
        type: 'number',
        step: 600,
        min: 0,
        help: '上游没有的瓦片（未渲染区域）',
      },
      {
        path: 'browserCacheSeconds',
        label: '浏览器缓存（秒）',
        type: 'number',
        step: 60,
        min: 0,
        help: '瓦片响应的 Cache-Control max-age',
      },
      {
        path: 'discoveryRefreshSeconds',
        label: '世界列表刷新间隔（秒）',
        type: 'number',
        step: 60,
        min: 10,
        help: '重新读取上游的世界 / 地图列表',
      },
      { path: 'upstreamTimeoutSeconds', label: '上游请求超时（秒）', type: 'number', step: 1, min: 0 },
      {
        path: 'upstreamConcurrency',
        label: '上游最大并发请求数',
        type: 'number',
        step: 1,
        min: 0,
        max: 64,
        help: '避免拖垮上游地图服务器',
      },
      {
        path: 'renderJpegQuality',
        label: '合成瓦片 JPEG 质量',
        type: 'number',
        step: 5,
        min: 1,
        max: 100,
        help: '后端合成瓦片的编码质量',
      },
    ],
  },
];

export const SECTION_LABELS: Record<SettingsSection, string> = {
  frontend: '前端显示',
  route: '路线查询',
  plugin: '插件链路',
  realtime: '实时列车',
  tiles: '世界底图',
};

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<any>((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setPath<T>(obj: T, path: string, value: unknown): T {
  const keys = path.split('.');
  const clone: any = structuredClone(obj);
  let cur = clone;
  for (const k of keys.slice(0, -1)) cur = cur[k] ??= {};
  cur[keys[keys.length - 1]] = value;
  return clone;
}

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
