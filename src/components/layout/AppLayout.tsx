import { Suspense, useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ChevronLeft, Fan } from 'lucide-react';
import { navigation, pages } from '../../app/routes';
import { usePolling } from '../../hooks/usePolling';
import { useConnectionStore } from '../../stores/connection';
import { useSaveErrors } from '../../stores/persistence';
import { useUpdateStore } from '../../stores/update';
import { Toast } from '../ui/Toast';

export function AppLayout() {
  usePolling();
  const { pathname } = useLocation();
  const current = pages.find(page => page.path === pathname);
  const parent = current && 'parent' in current ? current.parent : undefined;
  const { connected, deviceName, state, demo } = useConnectionStore();
  const update = useUpdateStore(s => s.pending);
  const issues = useSaveErrors();

  useEffect(() => {
    document.title = (current?.title ?? '页面') + ' · W96P';
    window.scrollTo(0, 0);
  }, [current]);

  return <>
    <header className="top">
      <div className="top-inner wrap">
        <Link className="brand" to="/" aria-label="W96P 控制首页">
          <span><Fan size={24} strokeWidth={1.8} /></span>W96P
        </Link>
        <nav aria-label="主导航">
          {Object.values(navigation).map(({ path, icon: Icon, title }) =>
            <Link key={path} to={path} aria-current={(parent ?? current)?.path === path ? 'page' : undefined}>
              <Icon size={20} />{title}
              {update && path === navigation.settings.path && <i className="update-dot" aria-label="有可用更新" />}
            </Link>)}
        </nav>
        <div className={'connection' + (connected ? ' online' : '')} role="status">
          <i /><span>{connected ? (demo ? '演示 · ' : '') + deviceName : state === 'connecting' ? '连接中' : '未连接'}</span>
        </div>
      </div>
    </header>
    <main className="wrap">
      {Object.entries(issues).map(([area, message]) => message &&
        <p className="error" role="alert" key={area}>{area}{message}</p>)}
      {parent && <div className="page-head">
        <h1><Link to={parent.path} className="icon-button" aria-label={'返回' + parent.title}><ChevronLeft /></Link>{current?.title}</h1>
      </div>}
      <Suspense fallback={<p role="status">正在加载…</p>}><Outlet /></Suspense>
    </main>
    <Toast />
  </>;
}
