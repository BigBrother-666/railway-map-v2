import { useState } from 'react';
import { useStore } from '../../store/useStore';
import { api } from '../../api/client';
import type { PurchaseReason, RoutePath } from '../../types';
import { getConfig } from '../../config.ts';

const REASON_TEXT: Record<PurchaseReason, string> = {
  'player-offline': '请先进入游戏，在线后才能交付车票',
  'invalid-route': '路线无效，请刷新地图后重试',
  'insufficient-funds': '余额不足',
  'traversal-running': '铁路系统正在遍历，请稍后再试',
  'purchase-disabled': '当前未开放网页购票',
  'rate-limited': '购票太频繁，请稍后再试',
  'internal-error': '游戏服务器无响应，请稍后再试',
};

export function usePurchase(path: RoutePath) {
  const player = useStore((s) => s.player);
  const meta = useStore((s) => s.meta);
  const showToast = useStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const canPurchase = !!player && !!meta?.online;
  const purchaseHint = !player ? '请先登录后购票' : !meta?.online ? '游戏服务器离线，暂不可购票' : '';

  const purchaseLeg = async (leg: RoutePath, throughContinuation = false) => {
    return api.purchase({ nodeIds: leg.nodeIds, lineIdSequence: leg.lineIdSequence, throughContinuation });
  };

  const purchase = async () => {
    setBusy(true);
    try {
      if (path.kind === 'through' && path.journey) {
        // 联程票：顺序下发各段购票（复刻插件 ThroughTicket 一次买整程、逐段交付）
        const legs = path.journey.legs;
        const names: string[] = [];
        let totalPaid = 0;
        for (let i = 0; i < legs.length; i++) {
          // 首段正常受购票频率限制，后续段标记为续段跳过间隔检查（同一次联程购票）。
          const result = await purchaseLeg(legs[i], i > 0);
          if (!result.success) {
            showToast('error', `第 ${i + 1} 段购票失败：${result.reason ? REASON_TEXT[result.reason] : '未知原因'}`);
            return;
          }
          names.push(result.ticketName ?? `第${i + 1}段`);
          totalPaid += result.price ?? 0;
        }
        showToast(
          'success',
          `联程票购票成功：${names.join(' + ')}（共花费 ${totalPaid.toFixed(2)} ${getConfig().currencyName}）`,
        );
        return;
      }
      const result = await purchaseLeg(path);
      if (result.success) {
        showToast(
          'success',
          `购票成功：${result.ticketName ?? ''}（花费 ${result.price?.toFixed(2)}，余额 ${result.balanceAfter?.toFixed(2)}）`,
        );
      } else {
        showToast('error', result.reason ? REASON_TEXT[result.reason] : '购票失败');
      }
    } catch {
      showToast('error', '购票请求失败');
    } finally {
      setBusy(false);
    }
  };
  return { busy, canPurchase, purchaseHint, purchase };
}
