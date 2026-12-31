import { createBrowserRouter, Link, Navigate } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { pages, redirects } from './routes';
import { PageError } from '../components/layout/PageError';

export const router = createBrowserRouter([{
  element: <AppLayout />,
  children: [
    ...pages.map(({ path, page: Page }) => ({ path, element: <Page />, errorElement: <PageError /> })),
    ...Object.entries(redirects).map(([path, to]) => ({ path, element: <Navigate to={to} replace /> })),
    { path: '*', element: <section className="panel"><h1>找不到页面</h1><Link to="/">返回控制页</Link></section> },
  ],
}]);
