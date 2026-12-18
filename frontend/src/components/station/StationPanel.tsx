import { Action, Tool } from '../ui/Controls';
import { X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { getConfig, CONTACT_SYSTEM_ID } from '../../config';

export function StationPanel() {
  const name = useStore((s) => s.selectedStation);
  const graph = useStore((s) => s.graph);
  const lines = useStore((s) => s.lines);
  const systems = useStore((s) => s.systemMap);
  const openRoutePanel = useStore((s) => s.openRoutePanel);
  const highlightLine = useStore((s) => s.highlightLine);
  const highlightLineId = useStore((s) => s.highlightLineId);
  const close = useStore((s) => s.closeSidebar);
  const player = useStore((s) => s.player);
  const stationAliases = useStore((s) => s.stationAliases);
  if (!name) return null;
  const nameEn = stationAliases[name];

  // 收集该站所属线路 / 系统（排除联络线 contact：它是特殊 systemId，不作为车站的所属线路/系统展示）
  const lineIds = new Set<string>();
  const systemIds = new Set<string>();
  for (const id of graph?.stationNodes(name) ?? []) {
    const n = graph?.nodes.get(id);
    n?.lineIds.forEach((l) => lineIds.add(l));
    n?.systemIds.forEach((s) => {
      if (s !== CONTACT_SYSTEM_ID) systemIds.add(s);
    });
  }
  const lineList = lines.filter((l) => lineIds.has(l.id) && l.systemId !== CONTACT_SYSTEM_ID);
  // 车站只经过仅展示线路（不计联络线）时不能购票，禁用路线查询
  const displayOnlyStation = lineList.length > 0 && lineList.every((l) => l.displayOnly);

  return (
    <div className="panel">
      <div className="panel-header station-header">
        <div className="station-title-block">
          <div className="station-eyebrow">车站</div>
          <h2>{name}</h2>
          {nameEn && (
            <div className="station-name-en" lang="en">
              {nameEn}
            </div>
          )}
          <div className="station-sub">
            {lineList.length} 条线路 · {systemIds.size} 个铁路系统
          </div>
        </div>
        <Tool className="icon-btn" aria-label="关闭" onClick={close}>
          <X size={18} aria-hidden />
        </Tool>
      </div>
      <div className="panel-body">
        <div className="panel-section">
          <div className="label">所属线路</div>
          <div className="line-cards">
            {lineList.length === 0 && <span className="muted">—</span>}
            {lineList.map((l) => (
              <button
                key={l.id}
                type="button"
                className={`line-card line-card-btn ${highlightLineId === l.id ? 'active' : ''}`}
                onClick={() => highlightLine(highlightLineId === l.id ? null : l.id)}
                title={`高亮显示 ${l.name}`}
              >
                <span className="line-card-bar" style={{ background: l.color }} />
                <img
                  className="system-logo"
                  src={systems.get(l.systemId)?.logoUrl || getConfig().defaultSystemLogo}
                  alt=""
                />
                {l.name}
              </button>
            ))}
          </div>
        </div>
        <div className="panel-section">
          <div className="label">所属铁路系统</div>
          <div className="line-cards">
            {[...systemIds].map((sid) => (
              <div key={sid} className="line-card">
                <img className="system-logo" src={systems.get(sid)?.logoUrl || getConfig().defaultSystemLogo} alt="" />
                {systems.get(sid)?.name ?? sid}
              </div>
            ))}
          </div>
        </div>
      </div>
      {!player ? (
        <div className="hint muted">请先登录后查询路线</div>
      ) : displayOnlyStation ? (
        <div className="hint muted">该车站仅展示，无法查询路线</div>
      ) : undefined}
      <Action
        className="btn primary"
        disabled={!player || displayOnlyStation}
        title={!player ? '请先登录后查询路线' : displayOnlyStation ? '该车站仅展示，无法查询路线' : undefined}
        onClick={() => openRoutePanel(name)}
      >
        路线
      </Action>
    </div>
  );
}
