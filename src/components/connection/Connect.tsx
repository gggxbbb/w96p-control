import { Bluetooth, X } from 'lucide-react';
import { useBle } from '../../hooks/useBle';

function bluetoothIssue() {
  if (!window.isSecureContext) return '请使用 HTTPS 或本机地址打开控制面板';
  if (typeof navigator.bluetooth?.requestDevice !== 'function') {
    return '请在支持 Web Bluetooth 的浏览器中打开控制面板';
  }
}

export function Connect() {
  const { connect, disconnect, error, state } = useBle();
  const selecting = state === 'connecting';
  const issue = bluetoothIssue();
  return <div className="connect">
    {selecting
      ? <button onClick={disconnect}><X />取消连接</button>
      : <button className="primary" disabled={!!issue} onClick={() => void connect()}><Bluetooth />连接设备</button>}
    {(issue || error) && <p className="error" role="alert">{issue ?? error}</p>}
  </div>;
}
