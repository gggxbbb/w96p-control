import { Link, useRouteError } from 'react-router-dom';
import { errorText } from '../../stores/toast';

export function PageError() {
  const error = useRouteError();
  return <section className="panel">
    <h1>页面加载失败</h1>
    <p role="alert">{errorText(error)}</p>
    <Link to="/">返回控制页</Link>
  </section>;
}
