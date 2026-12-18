import { Button, IconButton, Theme } from '@radix-ui/themes';
import type { ComponentProps, ReactNode } from 'react';
import type { ResolvedTheme } from '../../theme';
import styles from './Controls.module.css';

export function InterfaceTheme({ theme, children }: { theme: ResolvedTheme; children: ReactNode }) {
  return (
    <Theme asChild appearance={theme} accentColor="amber" grayColor="slate" radius="large" hasBackground={false}>
      {children}
    </Theme>
  );
}

export function Action({ className = '', ...props }: ComponentProps<typeof Button>) {
  return <Button type="button" variant="surface" className={styles.action + ' ' + className} {...props} />;
}

export function Tool({ className = '', ...props }: ComponentProps<typeof IconButton>) {
  return <IconButton type="button" variant="soft" color="gray" className={styles.tool + ' ' + className} {...props} />;
}
