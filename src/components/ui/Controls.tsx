import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Switch({ label, value, onChange, disabled }: {
  label: string; value?: boolean; onChange: (on: boolean) => void; disabled?: boolean;
}) {
  return <button className="switch" role="switch" aria-label={label} aria-checked={value ?? false}
    disabled={disabled || value === undefined} onClick={() => onChange(!value)}><span /></button>;
}

export function Row({ label, detail, children }: { label: ReactNode; detail?: ReactNode; children: ReactNode }) {
  return <div className="row">
    <div><strong>{label}</strong>{detail && <small>{detail}</small>}</div>
    {children}
  </div>;
}

export function PageLink({ page, icon }: { page: { title: string; path: string }; icon: ReactNode }) {
  return <Link className="row page-link" to={page.path}>
    <strong>{icon}{page.title}</strong><ChevronRight size={18} />
  </Link>;
}

export function Panel({ title, extra, children, className = '' }: {
  title: ReactNode; extra?: ReactNode; children: ReactNode; className?: string;
}) {
  return <section className={'panel ' + className}>
    <div className="panel-head"><h2>{title}</h2>{extra}</div>
    {children}
  </section>;
}
