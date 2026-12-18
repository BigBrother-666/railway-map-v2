import { Action } from '../../components/ui/Controls';
/** 铁路系统详情：系统信息 / 成员 / Logo 编辑、删除（仅创建者或管理员），以及线路列表与线路编辑。 */
import { useMemo, useState } from 'react';
import { api } from '../../api/client';
import { getConfig } from '../../config';
import { centerApi } from '../api';
import type { CenterContext } from '../CenterApp';
import { parseStations } from '../lineFormat';
import { navigate } from '../router';
import type { PrivateLine } from '../types';
import {
  Card,
  ConfirmModal,
  Empty,
  ErrorState,
  formatNumber,
  Loading,
  PageHeader,
  PluginOfflineBanner,
  successText,
  useAsync,
  useNotice,
} from '../ui';
import { LineEditor } from './LineEditor';
import { SystemEditModal, LogoCard } from './SystemEditor';

export function SystemPage({ id, ctx }: { id: string; ctx: CenterContext }) {
  const sys = useAsync(() => centerApi.system(id), [id]);
  const lines = useAsync(() => centerApi.systemLines(id), [id]);
  // 全服线路 id，用于识别末项转线目标（可能是其它系统的线路）；转线不计入车站数
  const globalLines = useAsync(() => api.lines().catch(() => []), []);
  const knownLineIds = useMemo(
    () => [...(lines.data ?? []).map((l) => l.id), ...(globalLines.data ?? []).map((l) => l.id)],
    [lines.data, globalLines.data],
  );
  const { notify, node: notice } = useNotice();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editLine, setEditLine] = useState<PrivateLine | null>(null);
  const [deleteLine, setDeleteLine] = useState<PrivateLine | null>(null);
  const online = ctx.profile.pluginOnline;

  if (sys.loading && !sys.data) return <Loading rows={6} />;
  if (sys.error || !sys.data) return sys.error ? <ErrorState error={sys.error} onRetry={sys.reload} /> : null;
  const s = sys.data;
  const currency = getConfig().currencyName;
  const editableSystems = ctx.profile.systems;

  // 插件写入后会推送新快照，稍等再刷新以拿到最新数据
  const refreshSoon = () =>
    setTimeout(() => {
      void sys.reload();
      void lines.reload();
      void ctx.refreshProfile();
    }, 600);

  return (
    <>
      {notice}
      <PageHeader
        title={s.name}
        sub={<span className="c-mono">{s.id}</span>}
        actions={
          <>
            {s.canEdit && (
              <Action className="c-btn" disabled={!online} onClick={() => setEditing(true)}>
                编辑系统
              </Action>
            )}
            {s.canDelete && (
              <Action className="c-btn danger" disabled={!online} onClick={() => setDeleting(true)}>
                删除系统
              </Action>
            )}
          </>
        }
      />
      <PluginOfflineBanner online={online} />

      <div className="c-grid-2">
        <Card title="基本信息">
          <dl className="c-dl">
            <dt>每公里票价</dt>
            <dd>
              {s.pricePerKm != null
                ? `${s.pricePerKm} ${currency}/km`
                : `未单独设置，使用默认 ${s.effectivePricePerKm ?? getConfig().defaultPricePerKm} ${currency}/km`}
            </dd>
            <dt>创建者</dt>
            <dd>{s.creatorName || <span className="c-mono">{s.creator}</span>}</dd>
            <dt>累计营收</dt>
            <dd>
              {formatNumber(s.income)} {currency}
              <span className="c-muted">（已发放 {formatNumber(s.withdrawn)}）</span>
            </dd>
            <dt>线路数</dt>
            <dd>{s.lineCount}</dd>
          </dl>
        </Card>
        <Card title={`成员（${s.members.length}）`}>
          <ul className="c-member-list">
            {s.members.map((m) => (
              <li key={m}>
                <span className="c-ellipsis" title={s.memberNames[m] || undefined}>
                  {s.memberNames[m] || '未知玩家'}
                </span>
                <span className="c-muted c-mono c-ellipsis" title={m}>{m}</span>
                {m === s.creator && <span className="c-tag">创建者</span>}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <LogoCard sys={s} online={online} notify={notify} onDone={refreshSoon} />

      <Card title={`线路（${lines.data?.length ?? 0}）`} className="c-system-lines">
        {lines.loading && !lines.data ? (
          <Loading />
        ) : lines.error ? (
          <ErrorState error={lines.error} onRetry={lines.reload} />
        ) : !lines.data || lines.data.length === 0 ? (
          <Empty title="还没有线路" hint="线路需要在游戏内通过 /ticketconfig editRoute 创建，网页端不能新建。" />
        ) : (
          <div className="c-table-wrap">
            <table className="c-table">
              <thead>
                <tr>
                  <th>线路</th>
                  <th>ID</th>
                  <th>车站数</th>
                  <th className="c-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {lines.data.map((l) => (
                  <tr key={l.id}>
                    <td className="c-line-name">
                      <span className="c-swatch" style={{ background: l.color }} />
                      {l.name}
                    </td>
                    <td data-label="ID" className="c-mono">
                      {l.id}
                    </td>
                    <td data-label="车站数">{parseStations(l.bossbarStations, l.id, knownLineIds).stations.length}</td>
                    <td className="c-right c-actions">
                      <Action className="c-btn small" disabled={!online || !s.canEdit} onClick={() => setEditLine(l)}>
                        编辑
                      </Action>
                      <Action
                        className="c-btn small danger-ghost"
                        disabled={!online || !s.canEdit}
                        onClick={() => setDeleteLine(l)}
                      >
                        删除
                      </Action>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && (
        <SystemEditModal
          sys={s}
          onClose={() => setEditing(false)}
          onSaved={(warnings) => {
            notify('success', successText('已保存并同步到游戏服务器', warnings));
            refreshSoon();
          }}
        />
      )}
      {deleting && (
        <ConfirmModal
          title="删除铁路系统"
          confirmText="永久删除"
          requireInput={s.id}
          message={
            <>
              <p>
                将删除铁路系统 <b>{s.name}</b> 及其全部 {lines.data?.length ?? s.lineCount}{' '}
                条线路，并清除对应的线路地理数据。 未发放的营收会一并丢失。此操作不可撤销。
              </p>
              {lines.data && lines.data.length > 0 && (
                <p className="c-muted">将被删除的线路：{lines.data.map((l) => l.name).join('、')}</p>
              )}
            </>
          }
          onConfirm={async () => {
            await centerApi.deleteSystem(s.id);
            await ctx.refreshProfile();
            navigate('/me');
          }}
          onClose={() => setDeleting(false)}
        />
      )}
      {editLine && (
        <LineEditor
          line={editLine}
          allLines={lines.data ?? []}
          systems={editableSystems}
          onClose={() => setEditLine(null)}
          onSaved={(warnings) => {
            notify('success', successText('线路已保存，插件已重载线路配置', warnings));
            refreshSoon();
          }}
        />
      )}
      {deleteLine && (
        <ConfirmModal
          title="删除线路"
          confirmText="删除"
          requireInput={deleteLine.id}
          message={
            <p>
              将删除线路 <b>{deleteLine.name}</b>，并清除其线路地理数据。此操作不可撤销。
            </p>
          }
          onConfirm={async () => {
            await centerApi.deleteLine(deleteLine.id);
            notify('success', '线路已删除');
            refreshSoon();
          }}
          onClose={() => setDeleteLine(null)}
        />
      )}
    </>
  );
}
