import { InterfaceTheme } from './components/ui/Controls';
import { useEffect, useRef, useState } from 'react';
import { HeatLegend, useHeatmap } from './components/Heatmap';
import { useStore } from './store/useStore';
import { useRealtime } from './api/realtime';
import { MapView } from './components/MapView';
import { MapSearch } from './components/MapSearch';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { Toast } from './components/Toast';
import { useTheme } from './theme';
import { consumeLoginResult } from './login';

export function App() {
  const { choice, setChoice, theme } = useTheme();
  const [heatEnabled, setHeatEnabled] = useState(false);
  const heat = useHeatmap(heatEnabled);

  useEffect(() => {
    document.documentElement.dataset.mapTheme = theme;
    return () => {
      delete document.documentElement.dataset.mapTheme;
    };
  }, [theme]);
  const panelRef = useRef<HTMLDivElement>(null);
  const panel = useStore((s) => (s.sidebar === 'idle' ? 'idle' : s.sidebarCollapsed ? 'collapsed' : 'open'));
  const init = useStore((s) => s.init);
  const loading = useStore((s) => s.loading);
  const loadError = useStore((s) => s.loadError);
  const online = useStore((s) => s.meta?.online ?? false);
  const showToast = useStore((s) => s.showToast);
  const refreshPlayer = useStore((s) => s.refreshPlayer);

  useEffect(() => {
    init();
  }, [init]);

  // OAuth 回调后地址带 ?login=success|error；读取后弹提示、拉取登录态并清理 URL。
  useEffect(() => {
    const result = consumeLoginResult();
    if (!result) return;
    showToast(result.kind, result.message);
    if (result.kind === 'success') refreshPlayer();
  }, [showToast, refreshPlayer]);

  // 实时列车（仅游戏在线时连）
  useRealtime(online);

  return (
    <InterfaceTheme theme={theme}>
      <div className="app">
        <TopBar themeChoice={choice} setTheme={setChoice} heatEnabled={heatEnabled} toggleHeat={() => setHeatEnabled(v => !v)} />
        <div className="app-body" data-panel={panel}>
          <MapView theme={theme} panelRef={panelRef} heat={heat.data} />
          {heatEnabled && <HeatLegend {...heat} theme={theme} />}
          <LeftSidebar panelRef={panelRef} />

          <MapSearch />
          <RightSidebar />
          {loading && <div className="overlay">加载中…</div>}
          {loadError && <div className="overlay error">加载失败：{loadError}</div>}
        </div>
        <Toast />
      </div>
    </InterfaceTheme>
  );
}
