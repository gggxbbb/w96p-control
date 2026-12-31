import type { ReactNode } from 'react';

export function Readings({ items }: { items: [string, ReactNode][] }) {
  return <dl className="readings">{items.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}
  </dl>;
}
