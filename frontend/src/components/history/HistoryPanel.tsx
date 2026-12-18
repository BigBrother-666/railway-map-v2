import { Action, Tool } from '../ui/Controls';
import { X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { getConfig } from '../../config';
import type { RideHistoryItem } from '../../types';

export function HistoryPanel() {
  const history = useStore((s) => s.rideHistory);
  const loading = useStore((s) => s.historyLoading);
  const selectedId = useStore((s) => s.selectedHistoryId);
  const loadRideHistory = useStore((s) => s.loadRideHistory);
  const selectHistory = useStore((s) => s.selectHistory);
  const close = useStore((s) => s.closeSidebar);

  return (
    <div className="panel panel-fill">
      <div className="panel-header station-header">
        <div className="station-title-block">
          <div className="station-eyebrow">我的行程</div>
          <h2>乘车历史</h2>
          {history && <div className="station-sub">共 {history.total} 条记录</div>}
        </div>
        <Tool className="icon-btn" aria-label="关闭" onClick={close}>
          <X size={18} aria-hidden />
        </Tool>
      </div>
      <div className="panel-body history-list">
        {loading && <div className="muted">加载中…</div>}
        {!loading && history?.items.length === 0 && <div className="muted">暂无乘车历史</div>}
        {history?.items.map((item) => (
          <HistoryCard
            key={item.id}
            item={item}
            selected={selectedId === item.id}
            onClick={() => selectHistory(item)}
          />
        ))}
      </div>
      {history && history.totalPages > 1 && (
        <div className="pager">
          <Action
            className="btn ghost"
            disabled={history.page <= 1 || loading}
            onClick={() => loadRideHistory(history.page - 1)}
          >
            上一页
          </Action>
          <span className="muted">
            {history.page} / {history.totalPages}
          </span>
          <Action
            className="btn ghost"
            disabled={history.page >= history.totalPages || loading}
            onClick={() => loadRideHistory(history.page + 1)}
          >
            下一页
          </Action>
        </div>
      )}
    </div>
  );
}

function HistoryCard({ item, selected, onClick }: { item: RideHistoryItem; selected: boolean; onClick: () => void }) {
  const distance = item.distance > 0 ? item.distance : estimateNodeDistance(item);
  return (
    <button className={`history-card ${selected ? 'selected' : ''}`} onClick={onClick}>
      <div className="history-card-head">
        <span className={`history-badge ${item.express ? 'express' : ''}`}>{item.express ? '快速车' : '普通车'}</span>
        <span className="history-time">{formatTime(item.startedAt)}</span>
      </div>
      <div className="history-route">
        <span className="history-endpoint">
          <span className="history-dot start" />
          {item.startStation}
        </span>
        <span className="history-endpoint">
          <span className="history-dot end" />
          {item.endStation}
        </span>
      </div>
      <div className="history-meta">
        <span className="history-pill">{distance.toFixed(2)} km</span>
        {item.express && (
          <span className="history-pill">
            实付 {Number(item.paidFare ?? 0).toFixed(2)} {getConfig().currencyName}
          </span>
        )}
      </div>
    </button>
  );
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleString();
}

function estimateNodeDistance(item: RideHistoryItem): number {
  const graph = useStore.getState().graph;
  if (!graph) return 0;
  let meters = 0;
  for (let i = 0; i < item.nodeIds.length - 1; i++) {
    const link = graph.links(item.nodeIds[i]).find((l) => l.to === item.nodeIds[i + 1]);
    if (link) meters += link.distance;
  }
  return meters / 1000;
}
