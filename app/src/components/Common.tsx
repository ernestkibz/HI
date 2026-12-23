import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function EmptyState({
  icon = 'file',
  title,
  text,
  children,
}: {
  icon?: IconName;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

export function StatusPill({
  ok,
  label,
}: {
  ok: boolean;
  label?: string;
}) {
  return (
    <span className={`pill ${ok ? 'ok' : 'off'}`}>
      <span className="pill-dot" />
      {label || (ok ? 'Available' : 'Not available')}
    </span>
  );
}

export function Banner({
  kind = 'info',
  children,
}: {
  kind?: 'info' | 'warn' | 'lock';
  children: ReactNode;
}) {
  return (
    <div className={`banner ${kind}`}>
      <Icon name={kind === 'lock' ? 'shield' : kind === 'warn' ? 'help' : 'cpu'} size={15} />
      <div>{children}</div>
    </div>
  );
}
