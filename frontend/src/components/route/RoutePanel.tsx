import { Tool } from '../ui/Controls';
import { X, ArrowDownUp } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { StationSearch } from '../StationSearch';
import { RouteCard } from '../RouteCard';

export function RoutePanel() {
  const graph = useStore((s) => s.graph);
  const startStation = useStore((s) => s.startStation);
  const endStation = useStore((s) => s.endStation);
  const nextPick = useStore((s) => s.nextPick);
  const candidates = useStore((s) => s.candidates);
  const searching = useStore((s) => s.searching);
  const searchError = useStore((s) => s.searchError);
  const setEndpoint = useStore((s) => s.setEndpoint);
  const swapEndpoints = useStore((s) => s.swapEndpoints);
  const close = useStore((s) => s.closeSidebar);

  const stationNames = graph?.allStationNames() ?? [];

  return (
    <div className="panel">
      <div className="panel-header">
        <h2>路线查询</h2>
        <Tool className="icon-btn" aria-label="关闭" onClick={close}>
          <X size={18} aria-hidden />
        </Tool>
      </div>
      <div className="panel-section route-search-fixed">
        <StationSearch
          value={startStation}
          placeholder={nextPick === 'start' ? '选择起点（或点击地图车站）' : '起点'}
          stations={stationNames}
          onSelect={(n) => setEndpoint('start', n)}
          onClear={() => setEndpoint('start', null)}
        />
        <div className="route-swap-row">
          <Tool
            className="route-swap-btn"
            onClick={swapEndpoints}
            disabled={!startStation && !endStation}
            aria-label="交换起点和终点"
            title="交换起点和终点"
          >
            <ArrowDownUp size={18} aria-hidden />
          </Tool>
        </div>
        <StationSearch
          value={endStation}
          placeholder={nextPick === 'end' ? '选择终点（或点击地图车站）' : '终点'}
          stations={stationNames}
          onSelect={(n) => setEndpoint('end', n)}
          onClear={() => setEndpoint('end', null)}
        />
        <div className="hint muted">下一次点击地图车站将设为：{nextPick === 'start' ? '起点' : '终点'}</div>
      </div>
      <div className="panel-body route-list">
        {searching && (
          <div className="route-searching">
            <span className="spinner" aria-hidden="true" />
            <span>查询中…</span>
          </div>
        )}
        {!searching && searchError && <div className="route-error">{searchError}</div>}
        {!searching && !searchError && startStation && endStation && candidates.length === 0 && (
          <div className="muted">所选两站间暂无可用路线（直达 / 联程票）</div>
        )}
        {!searching && candidates.map((p, i) => <RouteCard key={i} path={p} index={i} />)}
      </div>
    </div>
  );
}
