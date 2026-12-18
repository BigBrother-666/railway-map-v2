import { Action, Tool } from '../../components/ui/Controls';
import { X } from 'lucide-react';
import { useState } from 'react';
import { getConfig } from '../../config';
import { centerApi, CenterError } from '../api';
import type { PlayerRow, SystemDetail } from '../types';
import { Card, successText, toCenterError } from '../ui';
import { EditModalFrame } from '../EditModalFrame';
export function SystemEditModal({
  sys,
  onClose,
  onSaved,
}: {
  sys: SystemDetail;
  onClose: () => void;
  onSaved: (warnings?: string[] | null) => void;
}) {
  const [name, setName] = useState(sys.name);
  const [price, setPrice] = useState(sys.pricePerKm == null ? '' : String(sys.pricePerKm));
  const [members, setMembers] = useState<PlayerRow[]>(
    sys.members.map((m) => ({ uuid: m, name: sys.memberNames[m] ?? '' })),
  );
  const [err, setErr] = useState<CenterError | null>(null);
  const [busy, setBusy] = useState(false);
  const membersChanged = members.length !== sys.members.length || members.some((m, i) => m.uuid !== sys.members[i]);

  const submit = async () => {
    setErr(null);
    const p = price.trim() === '' ? null : Number(price);
    if (p !== null && (!Number.isFinite(p) || p < 0)) {
      setErr(new CenterError(400, 'invalid', '单价必须是非负数字，留空表示使用全局默认', 'pricePerKm'));
      return;
    }
    setBusy(true);
    try {
      const res = await centerApi.updateSystem(sys.id, {
        name: name.trim(),
        pricePerKm: p,
        members: sys.canEditMembers && membersChanged ? members.map((m) => m.uuid) : undefined,
      });
      onSaved(res.warnings);
      onClose();
    } catch (e) {
      setErr(toCenterError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <EditModalFrame title="编辑铁路系统" onClose={onClose} busy={busy} onSubmit={submit} error={err}>
      <label className="c-field">
        <span className="c-label">系统名称</span>
        <input
          className={`c-input ${err?.field === 'name' ? 'invalid' : ''}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="c-field">
        <span className="c-label">每公里票价（{getConfig().currencyName}/km）</span>
        <input
          className={`c-input ${err?.field === 'pricePerKm' ? 'invalid' : ''}`}
          inputMode="decimal"
          value={price}
          placeholder={`留空使用默认 ${sys.pricePerKm == null && sys.effectivePricePerKm != null ? sys.effectivePricePerKm : getConfig().defaultPricePerKm} ${getConfig().currencyName}/km`}
          onChange={(e) => setPrice(e.target.value)}
        />
        <span className="c-help">取值范围由插件 price-per-km-range 决定，超出范围会被拒绝。</span>
      </label>
      {sys.canEditMembers ? (
        <MemberEditor
          creator={sys.creator}
          members={members}
          onChange={setMembers}
          invalid={err?.field === 'members'}
        />
      ) : (
        <p className="c-help">只有系统创建者可以修改成员。</p>
      )}
    </EditModalFrame>
  );
}

function MemberEditor({
  creator,
  members,
  onChange,
  invalid,
}: {
  creator: string;
  members: PlayerRow[];
  onChange: (m: PlayerRow[]) => void;
  invalid: boolean;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlayerRow[]>([]);
  const [searching, setSearching] = useState(false);
  const search = async () => {
    const term = q.trim();
    if (!term) return;
    setSearching(true);
    try {
      const found = await centerApi.searchPlayers(term);
      // 允许直接输入 UUID 添加未在库中的玩家
      if (/^[0-9a-fA-F-]{32,36}$/.test(term) && !found.some((p) => p.uuid === term.toLowerCase())) {
        found.unshift({ uuid: term.toLowerCase(), name: '' });
      }
      setResults(found);
    } finally {
      setSearching(false);
    }
  };
  const add = (p: PlayerRow) => {
    if (!members.some((m) => m.uuid === p.uuid)) onChange([...members, p]);
    setResults([]);
    setQ('');
  };
  return (
    <div className={`c-field ${invalid ? 'invalid' : ''}`}>
      <span className="c-label">成员</span>
      <div className="c-chips">
        {members.map((m) => (
          <span key={m.uuid} className="c-chip">
            {m.name || m.uuid.slice(0, 8)}
            {m.uuid === creator ? (
              <span className="c-chip-note">创建者</span>
            ) : (
              <Tool
                type="button"
                className="c-chip-x"
                aria-label={`移除 ${m.name || m.uuid}`}
                onClick={() => onChange(members.filter((x) => x.uuid !== m.uuid))}
              >
                <X size={18} aria-hidden />
              </Tool>
            )}
          </span>
        ))}
      </div>
      <div className="c-inline">
        <input
          className="c-input"
          placeholder="搜索玩家名或输入 UUID"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void search();
            }
          }}
        />
        <Action type="button" className="c-btn" onClick={search} disabled={searching}>
          搜索
        </Action>
      </div>
      {results.length > 0 && (
        <ul className="c-suggest">
          {results.map((p) => (
            <li key={p.uuid}>
              <Action type="button" onClick={() => add(p)}>
                {p.name || '（未知名称）'} <span className="c-muted c-mono">{p.uuid}</span>
              </Action>
            </li>
          ))}
        </ul>
      )}
      <span className="c-help">只能搜索到已绑定网页登录或乘过车的玩家；也可直接输入完整 UUID。</span>
    </div>
  );
}

export function LogoCard({
  sys,
  online,
  notify,
  onDone,
}: {
  sys: SystemDetail;
  online: boolean;
  notify: (k: 'success' | 'error' | 'warn', t: string) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState<'' | 'web' | 'mc'>('');
  const disabled = !online || !sys.canEdit || busy !== '';
  const upload = async (kind: 'web' | 'mc', file: File | undefined) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      notify('error', '图片不能超过 3MB');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      notify('error', '只支持 PNG / JPEG / WebP / GIF 图片');
      return;
    }
    setBusy(kind);
    try {
      const res = await centerApi.uploadLogo(sys.id, kind, file);
      notify('success', successText('Logo 已更新', res.warnings));
      onDone();
    } catch (e) {
      notify('error', toCenterError(e).message);
    } finally {
      setBusy('');
    }
  };
  const clear = async (kind: 'web' | 'mc') => {
    setBusy(kind);
    try {
      await centerApi.clearLogo(sys.id, kind);
      notify('success', 'Logo 已清除，将使用默认图标');
      onDone();
    } catch (e) {
      notify('error', toCenterError(e).message);
    } finally {
      setBusy('');
    }
  };
  const slot = (kind: 'web' | 'mc', title: string, hint: string, url?: string | null) => (
    <div className="c-logo-slot">
      <div className="c-logo-preview">
        <img src={url || getConfig().defaultSystemLogo} alt={`${title}预览`} />
      </div>
      <div className="c-logo-info">
        <div className="c-logo-title">{title}</div>
        <div className="c-help">{hint}</div>
        <div className="c-inline">
          <label className={`c-btn small ${disabled ? 'disabled' : ''}`}>
            {busy === kind ? '上传中…' : '上传图片'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              disabled={disabled}
              onChange={(e) => {
                void upload(kind, e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {url && (
            <Action className="c-btn small danger-ghost" disabled={disabled} onClick={() => clear(kind)}>
              清除
            </Action>
          )}
        </div>
      </div>
    </div>
  );
  return (
    <Card title="系统 Logo">
      <div className="c-logo-grid">
        {slot('web', '网页 Logo', '显示在线路图侧边栏等网页位置。', sys.logoUrl)}
        {slot('mc', '游戏内 Logo', '显示在游戏内车票系统中。', sys.mcLogoUrl)}
      </div>
    </Card>
  );
}
