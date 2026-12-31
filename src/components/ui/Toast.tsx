import { useEffect } from 'react';
import { useToastStore } from '../../stores/toast';

export function Toast() {
  const msg = useToastStore((s) => s.msg);
  const error = useToastStore(s => s.error);
  const clear = useToastStore((s) => s.clear);

  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(clear, error ? 7000 : 3000);
    return () => clearTimeout(id);
  }, [msg, clear, error]);

  if (!msg) return null;

  return (
    <div className={error ? 'toast toast-error' : 'toast'} role={error ? 'alert' : 'status'}>
      {msg}
      <button type="button" onClick={clear} aria-label="关闭提示">×</button>
    </div>
  );
}
