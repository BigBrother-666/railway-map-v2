import { useDrag } from '@use-gesture/react';
import { Tool } from './ui/Controls';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { useStore } from '../store/useStore';
import { TrainInfo } from './TrainInfo';
import { TrainList } from './TrainList';
import { StationPanel } from './station/StationPanel';
import { LinePanel } from './line/LinePanel';
import { HistoryPanel } from './history/HistoryPanel';
import { RoutePanel } from './route/RoutePanel';

/** 左侧边栏：车站信息 / 路线查询 / 列车信息 / 实时列车列表（仿 Google 地图）。 */
export function LeftSidebar({ panelRef }: { panelRef: React.RefObject<HTMLDivElement> }) {
  const sidebar = useStore((s) => s.sidebar);
  // 折叠状态：折叠后侧栏滑出屏幕、只露出边缘按钮，避免手机上占屏过大。
  // 放在 store 中：打开面板 / 点击地图要素时由各 action 自动展开（关闭侧栏时也复位）。
  const collapsed = useStore((s) => s.sidebarCollapsed);
  const setCollapsed = useStore((s) => s.setSidebarCollapsed);
  const bindHandle = useDrag(
    ({ movement: [, dy], last, canceled, event }) => {
      const panel = panelRef.current;
      if (!panel) return;
      if (last || canceled || event.type === 'pointercancel') {
        panel.style.removeProperty('--drag-y');
        if (!canceled && event.type === 'pointerup' && Math.abs(dy) >= 40) {
          setCollapsed(dy > 0);
        }
        return;
      }
      panel.style.setProperty('--drag-y', dy + 'px');
    },
    { axis: 'y', filterTaps: true, pointer: { keys: false } },
  );

  if (sidebar === 'idle') return null;

  return (
    <div ref={panelRef} className={`sidebar sidebar-left ${collapsed ? 'collapsed' : ''}`}>
      <Tool
        {...bindHandle()}
        aria-expanded={!collapsed}
        className="sidebar-collapse-btn"
        onClick={() => setCollapsed(!collapsed)}
        aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'}
        title={collapsed ? '展开' : '折叠'}
      >
        {/* 移动端通过按钮伪元素显示拖动横杠 */}
        <span className="sidebar-collapse-icon" aria-hidden="true">
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </span>
      </Tool>
      {sidebar === 'station' && <StationPanel />}
      {sidebar === 'line' && <LinePanel />}
      {sidebar === 'route' && <RoutePanel />}
      {sidebar === 'train' && <TrainInfo />}
      {sidebar === 'trains' && <TrainList />}
      {sidebar === 'history' && <HistoryPanel />}
    </div>
  );
}
