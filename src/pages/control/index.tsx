import { lazy } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Welcome } from '../../components/connection/Welcome';
import { Connect } from '../../components/connection/Connect';
import { Daily } from '../../components/fan/Daily';
import { More } from '../../components/fan/More';
import { useBle } from '../../hooks/useBle';

const Monitor = lazy(() => import('../monitor'));
const views = [['daily', '日常控制'], ['more', '更多控制'], ['monitor', '实时监控']] as const;

export default function Control() {
  const { connected } = useBle();
  const [params] = useSearchParams();
  const view = views.find(([key]) => key === params.get('view'))?.[0] ?? 'daily';
  if (!connected && view === 'daily') return <Welcome />;
  return <>
    <div className="page-head">
      <h1>风扇控制</h1>
      <div className="segments tabs">
        {views.map(([key, label]) => <Link key={key} to={key === 'daily' ? '/' : '/?view=' + key}
          aria-current={view === key ? 'page' : undefined}>{label}</Link>)}
      </div>
    </div>
    {view === 'monitor' ? <>
      {!connected && <section className="panel connect-strip"><p>连接风扇后可查看实时读数。</p><Connect /></section>}
      <Monitor />
    </> : !connected ? <Welcome /> : view === 'more' ? <More /> : <Daily />}
  </>;
}
