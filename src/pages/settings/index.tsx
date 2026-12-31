import { Activity, Cpu, ExternalLink, Monitor, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { details, navigation } from '../../app/routes';
import { Connect } from '../../components/connection/Connect';
import { PageLink, Panel, Row } from '../../components/ui/Controls';
import { useBle } from '../../hooks/useBle';
import { useCurveStore } from '../../stores/curve';
import { useSettingsStore } from '../../stores/settings';
import { applyUpdate, checkForUpdate, updateBlocker, useUpdateStore } from '../../stores/update';

const themes = [['system', '系统', Monitor], ['light', '浅色', Sun], ['dark', '深色', Moon]] as const;

function Updates() {
  const { connected, busy, state } = useBle();
  const { available, pending, applying, checking, offline } = useUpdateStore();
  const dirty = useCurveStore(s => !!Object.keys(s.drafts).length);
  const block = pending && updateBlocker(connected, busy || state === 'connecting', dirty);
  return <Panel title="应用更新">
    <Row label={pending ? '新版本已就绪' : offline ? '离线资源已就绪' : '离线服务未启用'}>
      {pending
        ? <button className="primary" disabled={applying || !!block} onClick={applyUpdate}>{applying ? '正在更新…' : '更新并重新加载'}</button>
        : <button disabled={!available || checking} onClick={checkForUpdate}>{checking ? '正在检查…' : '检查更新'}</button>}
    </Row>
    {block && <p>{block}{dirty && !connected && <Link to={navigation.wind.path}> 查看草稿</Link>}</p>}
  </Panel>;
}

export default function Settings() {
  const { connected, state, deviceName, demo, connect, disconnect, busy } = useBle();
  const settings = useSettingsStore();
  const intervals = [...new Set([500, 1000, 2000, settings.pollIntervalMs])].sort((a, b) => a - b);
  return <>
    <div className="page-head"><h1>设置</h1></div>
    <div className="columns">
      <div className="column">
        <Panel title="设备连接">
          {connected ? <Row label={deviceName} detail={demo ? '离线演示' : '蓝牙已连接'}>
            <button disabled={busy} onClick={disconnect}>断开连接</button>
          </Row> : <Connect />}
          <PageLink page={details.firmware} icon={<Cpu />} />
          <PageLink page={details.diagnostic} icon={<Activity />} />
          {!connected && state !== 'connecting' && <details className="row-details">
            <summary>演示设备</summary>
            <div className="actions">{(['W96P', 'W66D'] as const).map(profile =>
              <button key={profile} onClick={() => void connect(profile)}>{profile} 演示</button>)}</div>
          </details>}
        </Panel>
        <Panel title="偏好设置">
          <Row label="外观">
            <div className="segments">
              {themes.map(([key, label, Icon]) => <button key={key} aria-pressed={settings.theme === key}
                onClick={() => settings.setTheme(key)}><Icon size={15} />{label}</button>)}
            </div>
          </Row>
          <Row label="轮询间隔">
            <select aria-label="轮询间隔" value={settings.pollIntervalMs} onChange={e => settings.setPollInterval(Number(e.target.value))}>
              {intervals.map(ms => <option key={ms} value={ms}>{ms / 1000} 秒</option>)}
            </select>
          </Row>
          <Row label="曲线编辑方式">
            <div className="segments">
              {(['canvas', 'textarea'] as const).map(key => <button key={key} aria-pressed={settings.curveEditorMode === key}
                onClick={() => settings.setCurveMode(key)}>{key === 'canvas' ? '画布' : '文本'}</button>)}
            </div>
          </Row>
        </Panel>
      </div>
      <div className="column">
        <Updates />
        <Panel title="关于">
          <Row label="支持设备"><span>W96P / W66D</span></Row>
          <Row label="代码版本"><code>{import.meta.env.VITE_COMMIT_HASH}</code></Row>
          <Row label="构建时间"><span>{new Date(import.meta.env.VITE_BUILD_TIME).toLocaleString('zh-CN')}</span></Row>
          <a href="https://github.com/gggxbbb/w96p-control" className="row page-link" target="_blank" rel="noreferrer">
            <strong>GitHub</strong><ExternalLink size={17} />
          </a>
        </Panel>
      </div>
    </div>
  </>;
}
