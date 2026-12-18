import { Action } from '../../components/ui/Controls';
/**
 * 服务器配置：按 schema 渲染 frontend（前端运行时配置）、route（寻路参数）、plugin（插件链路）、realtime（实时列车）、
 * tiles（世界底图：外部地图来源 + 静态瓦片）五段的分组表单。
 * 每项显示默认值、单项恢复默认；改动高亮，底部固定「保存 / 放弃」栏。保存后后端立即生效，前端用户刷新页面后生效。
 */
import { useEffect, useState } from 'react';
import { centerApi, type FieldError } from '../api';
import type {
  FrontendSettings,
  PluginSettings,
  RealtimeSettings,
  RouteSettings,
  SettingsResponse,
  SettingsSection,
  TileSourcesSettings,
} from '../types';
import {
  Card,
  ConfirmModal,
  ErrorState,
  formatTime,
  Loading,
  PageHeader,
  toCenterError,
  useAsync,
  useNotice,
} from '../ui';

import {
  FRONTEND_GROUPS,
  ROUTE_GROUPS,
  PLUGIN_GROUPS,
  REALTIME_GROUPS,
  TILES_GROUPS,
  SECTION_LABELS,
  getPath,
  setPath,
  same,
  type GroupDef,
} from './settingsSchema';
import { SettingField } from './SettingField';
import { TilesEditors } from './TilesEditors';
export function SettingsPage() {
  const { data, error, loading, reload, setData } = useAsync(() => centerApi.settings(), []);
  const [tab, setTab] = useState<SettingsSection>('frontend');

  if (loading && !data) return <Loading rows={8} />;
  if (error || !data) return error ? <ErrorState error={error} onRetry={reload} /> : null;

  return (
    <>
      <PageHeader
        title="服务器配置"
        sub="原 config.yml 中的 frontend / route / plugin / realtime 段及外部地图接入，保存在数据库中。"
      />
      <div className="c-tabs" role="tablist">
        {(Object.keys(SECTION_LABELS) as SettingsSection[]).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={tab === s}
            className={`c-tab ${tab === s ? 'active' : ''}`}
            onClick={() => setTab(s)}
          >
            {SECTION_LABELS[s]}
          </button>
        ))}
      </div>
      {tab === 'frontend' && (
        <SectionForm<FrontendSettings>
          key="frontend"
          section="frontend"
          value={data.frontend}
          defaults={data.defaults.frontend}
          meta={data.frontendMeta}
          groups={FRONTEND_GROUPS}
          save={(v) => centerApi.saveFrontend(v)}
          onSaved={setData}
        />
      )}
      {tab === 'route' && (
        <SectionForm<RouteSettings>
          key="route"
          section="route"
          value={data.route}
          defaults={data.defaults.route}
          meta={data.routeMeta}
          groups={ROUTE_GROUPS}
          save={(v) => centerApi.saveRoute(v)}
          onSaved={setData}
        />
      )}
      {tab === 'plugin' && (
        <SectionForm<PluginSettings>
          key="plugin"
          section="plugin"
          value={data.plugin}
          defaults={data.defaults.plugin}
          meta={data.pluginMeta}
          groups={PLUGIN_GROUPS}
          save={(v) => centerApi.savePlugin(v)}
          onSaved={setData}
        />
      )}
      {tab === 'realtime' && (
        <SectionForm<RealtimeSettings>
          key="realtime"
          section="realtime"
          value={data.realtime}
          defaults={data.defaults.realtime}
          meta={data.realtimeMeta}
          groups={REALTIME_GROUPS}
          save={(v) => centerApi.saveRealtime(v)}
          onSaved={setData}
        />
      )}
      {tab === 'tiles' && (
        <SectionForm<TileSourcesSettings>
          key="tiles"
          section="tiles"
          value={data.tiles}
          defaults={data.defaults.tiles}
          meta={data.tilesMeta}
          groups={TILES_GROUPS}
          save={(v) => centerApi.saveTiles(v)}
          onSaved={setData}
          extraFirst
          extra={(v, set) => <TilesEditors value={v} set={set} />}
        />
      )}
    </>
  );
}

function SectionForm<T extends object>({
  section,
  value,
  defaults,
  meta,
  groups,
  save,
  onSaved,
  extra,
  extraFirst,
}: {
  section: SettingsSection;
  value: T;
  defaults: T;
  meta: { updatedBy?: string; updatedAt?: number };
  groups: GroupDef[];
  save: (v: T) => Promise<SettingsResponse>;
  onSaved: (r: SettingsResponse) => void;
  extra?: (v: T, set: (v: T) => void, defaults: T) => React.ReactNode;
  /** extra 渲染在分组表单之前（默认之后）。 */
  extraFirst?: boolean;
}) {
  const [draft, setDraft] = useState<T>(value);
  const [fieldErrs, setFieldErrs] = useState<FieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const { notify, node } = useNotice();
  useEffect(() => setDraft(value), [value]);
  const dirty = !same(draft, value);

  // 离开页面前提示未保存的修改
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const errOf = (path: string) => fieldErrs.find((f) => f.field === path || f.field.startsWith(path + '.'))?.message;

  const submit = async () => {
    setBusy(true);
    setFieldErrs([]);
    try {
      const res = await save(draft);
      onSaved(res);
      notify('success', section === 'frontend' ? '已保存并生效，前端用户刷新页面后看到新配置' : '已保存并生效');
    } catch (e) {
      const ce = toCenterError(e);
      if (ce.fields) setFieldErrs(ce.fields);
      notify(
        'error',
        ce.fields ? `校验失败：${ce.fields.map((f) => `${f.field} ${f.message}`).join('；')}` : ce.message,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {node}
      <div className="c-muted c-settings-meta">
        {meta.updatedAt
          ? `最后修改：${formatTime(meta.updatedAt)}${meta.updatedBy === 'migration' ? '（从 config.yml 导入）' : ''}`
          : meta.updatedBy === 'migration'
            ? '从 config.yml 导入'
            : '当前使用默认值'}
        <button className="c-link" onClick={() => setResetting(true)}>
          全部恢复默认
        </button>
      </div>
      {extraFirst && extra?.(draft, setDraft, defaults)}
      {groups.map((g) => (
        <Card key={g.title} title={g.title}>
          {g.desc && <p className="c-help">{g.desc}</p>}
          <div className="c-settings-grid">
            {g.fields.map((f) => (
              <SettingField
                key={f.path}
                def={f}
                value={getPath(draft, f.path)}
                defaultValue={getPath(defaults, f.path)}
                changed={!same(getPath(draft, f.path), getPath(value, f.path))}
                error={errOf(f.path)}
                onChange={(v) => setDraft(setPath(draft, f.path, v))}
              />
            ))}
          </div>
        </Card>
      ))}
      {!extraFirst && extra?.(draft, setDraft, defaults)}
      <div className={`c-savebar ${dirty ? 'show' : ''}`} aria-hidden={!dirty}>
        <span>有未保存的修改</span>
        <Action
          className="c-btn"
          onClick={() => {
            setDraft(value);
            setFieldErrs([]);
          }}
          disabled={busy}
        >
          放弃
        </Action>
        <Action className="c-btn primary" onClick={submit} disabled={busy}>
          {busy ? '保存中…' : '保存'}
        </Action>
      </div>
      {resetting && (
        <ConfirmModal
          title="恢复默认配置"
          confirmText="恢复默认"
          message={<p>将「{SECTION_LABELS[section]}」全部配置恢复为默认值并立即生效。</p>}
          onConfirm={async () => {
            onSaved(await centerApi.resetSettings(section));
            notify('success', '已恢复默认');
          }}
          onClose={() => setResetting(false)}
        />
      )}
    </>
  );
}
