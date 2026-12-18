import { Action } from './ui/Controls';
import { TrainFront } from 'lucide-react';
import { useState } from 'react';
import { ThemeToggle } from './ThemeToggle';
import type { ThemeChoice } from '../theme';
import { useStore } from '../store/useStore';
import { api } from '../api/client';
import { avatarUrl, getConfig } from '../config';

/** 顶栏：标题、世界切换、插件在线状态、登录 / 玩家信息。 */
export function TopBar({
  themeChoice,
  setTheme,
  heatEnabled,
  toggleHeat,
}: {
  themeChoice: ThemeChoice;
  setTheme: (choice: ThemeChoice) => void;
  heatEnabled: boolean;
  toggleHeat: () => void;
}) {
  const worlds = useStore((s) => s.worlds);
  const currentWorld = useStore((s) => s.currentWorld);
  const setWorld = useStore((s) => s.setWorld);
  const meta = useStore((s) => s.meta);
  const player = useStore((s) => s.player);
  const logout = useStore((s) => s.logout);
  const refreshPlayer = useStore((s) => s.refreshPlayer);
  const openRideHistory = useStore((s) => s.openRideHistory);
  const openTrainList = useStore((s) => s.openTrainList);
  const trainCount = useStore((s) => s.trains.size);
  const [menuOpen, setMenuOpen] = useState(false);

  const testLogin = async () => {
    const uuids = getConfig().testAuthUUIDs ?? [];
    if (uuids.length === 0) return;
    const uuid = window.prompt(`输入测试登录 UUID：\n${uuids.join('\n')}`, uuids[0]);
    if (!uuid) return;
    await api.testLogin(uuid.trim());
    await refreshPlayer();
  };

  return (
    <div className="topbar">
      <div className="topbar-left">
        <span className="brand">
          <img src="/favicon.png" alt="" width={28} height={28} />
          <span>帕拉伦铁路线路图</span>
        </span>
        <Action
          className="btn ghost topbar-trains-btn"
          onClick={openTrainList}
          title="实时列车列表"
          aria-label={`实时列车列表，共 ${trainCount} 列`}
        >
          <span className={`status-dot ${meta?.online ? 'online' : 'offline'}`} />
          <TrainFront size={17} aria-hidden />
          <span className="hide-mobile"> 实时列车（{trainCount}）</span>
          <span className="show-mobile">{trainCount}</span>
        </Action>
      </div>
      {worlds.length > 1 && (
        <div className="topbar-center">
          <select aria-label="世界" value={currentWorld} onChange={(e) => setWorld(e.target.value)}>
            {worlds.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="topbar-right">
        <button type="button" role="switch" aria-label="热力图" aria-checked={heatEnabled}
          className="map-mode-switch" onClick={toggleHeat}>
          <span>普通地图</span><span>热力图</span>
        </button>
        <ThemeToggle className="theme-toggle" choice={themeChoice} onChange={setTheme} />
        {player ? (
          <div className="player-menu">
            <button
              className="avatar-btn"
              aria-label={player.name}
              aria-expanded={menuOpen}
              title={player.name}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <img src={avatarUrl(player.uuid || player.name)} alt="" />
            </button>
            {menuOpen && (
              <div className="player-popover">
                <div className="player-popover-name">{player.name}</div>
                <a className="menu-action" href="/me">
                  个人中心
                </a>
                <button
                  className="menu-action"
                  onClick={() => {
                    setMenuOpen(false);
                    openRideHistory();
                  }}
                >
                  乘车历史
                </button>
                <button
                  className="menu-action"
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                  }}
                >
                  退出登录
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="login-actions">
            {getConfig().testAuthEnabled && (
              <Action className="btn ghost" onClick={testLogin}>
                测试登录
              </Action>
            )}
            <Action asChild>
              <a className="btn primary" href={api.loginUrl()}>
                登录
              </a>
            </Action>
          </div>
        )}
      </div>
    </div>
  );
}
