import { useState } from 'react';

import { API_BASE } from '../config';
import type { Player } from '../types';

const PLACEHOLDER = '/player-avatar-placeholder.png';

interface Props {
  player: Player;
  className?: string;
  decorative?: boolean;
}

export function PlayerAvatar({ player, className, decorative = false }: Props) {
  const uuid = player.uuid.replace(/-/g, '').toLowerCase();
  const src = /^[0-9a-f]{32}$/.test(uuid) ? `${API_BASE}/players/${uuid}/avatar` : '';
  return (
    <AvatarImage
      key={src}
      src={src}
      className={className}
      alt={decorative ? '' : player.name}
      title={decorative ? undefined : player.name}
    />
  );
}

function AvatarImage({ src, ...props }: { src: string; className?: string; alt: string; title?: string }) {
  const [failed, setFailed] = useState(false);
  const usePlaceholder = !src || failed;
  return (
    <img
      {...props}
      src={usePlaceholder ? PLACEHOLDER : src}
      style={{ imageRendering: 'pixelated' }}
      onError={usePlaceholder ? undefined : () => setFailed(true)}
    />
  );
}
