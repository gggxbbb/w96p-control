import { useRef, useState } from 'react';
import { estimateCharge } from '../../battery/curve';
import { exportRecord, type DeviceLearnData } from '../../battery/records';
import { Connect } from '../../components/connection/Connect';
import { Panel, Row } from '../../components/ui/Controls';
import { Readings } from '../../components/ui/Readings';
import { useBle } from '../../hooks/useBle';
import { powerReadings } from '../../lib/readings';
import { useBatteryLearnStore } from '../../stores/batteryLearn';
import { endSampleInterval, useDeviceStore } from '../../stores/device';
import { reportError, useToastStore } from '../../stores/toast';
import { Charts } from './Charts';

function download(serial: string, data: DeviceLearnData, suffix = '') {
  const file = new Blob([exportRecord(serial, data)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'W96P-' + serial + suffix + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function ImportDevice({ select }: { select: (serial: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const addFromFile = useBatteryLearnStore(s => s.addFromFile);
  return <>
    <input ref={file} type="file" hidden accept="application/json,.json" onChange={async e => {
      const selected = e.target.files?.[0];
      e.target.value = '';
      if (!selected) return;
      setBusy(true);
      try {
        const serial = await addFromFile(await selected.text());
        select(serial);
        useToastStore.getState().show('已导入设备 ' + serial + ' 的学习记录');
      } catch (error) {
        reportError(error);
      } finally {
        setBusy(false);
      }
    }} />
    <button disabled={busy} onClick={() => file.current?.click()}>从文件添加设备记录</button>
  </>;
}

function Summary({ data, current }: { data: DeviceLearnData; current: boolean }) {
  const battery = useDeviceStore(s => current ? s.battery : undefined);
  const value = estimateCharge(data.dischargeTransitions, data.configuredCapacityMwh, battery?.voltageMv);
  const { pct } = powerReadings({ battery });
  const covered = value?.coverage ?? 0;
  const freshness = Date.now() - data.lastTickTs < 60 * 86400000 ? 1 : 0.6;
  const confidence = Math.round((12 + covered * .43 + Math.min(data.cycleCount, 4) * 8 +
    Math.min(12, data.dischargeTransitions.length / 5)) * covered / 100 * freshness);
  return <Panel title="学习结果">
    <Readings items={[
      ['配置容量', data.configuredCapacityMwh + ' mWh'],
      ['满充次数', data.cycleCount],
      ['学习容量', value && value.learnedCapacityMwh + ' mWh'],
      ['估算健康度', value && value.healthPct + '%'],
      ['实测区间覆盖', covered.toFixed(1) + '%'],
      ['可信度估算', confidence + '%'],
      ['电压估算电量', pct === undefined ? undefined : pct + '%'],
      ['学习估算电量', value?.socPct === undefined ? undefined : value.socPct + '%'],
      ['当前电压', battery && battery.voltageMv + ' mV'],
      ['原始电流', battery && battery.currentMa + ' mA'],
      ['最近能量变化', data.lastDeltaMwh.toFixed(3) + ' mWh'],
      ['最近采样', data.lastTickTs ? new Date(data.lastTickTs).toLocaleString('zh-CN') : undefined],
    ]} />
    <small>未测量的电压区间使用参考曲线补全。</small>
  </Panel>;
}

function Records({ serial, current }: { serial: string; current: boolean }) {
  const store = useBatteryLearnStore();
  const capacity = useDeviceStore(s => current ? s.battery?.capacityMwh : undefined);
  const data = store.devices[serial];
  const copies = store.archives.filter(copy => copy.serial === serial);
  const file = useRef<HTMLInputElement>(null);
  const mode = useRef<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);
  const [efficiency, setEfficiency] = useState<string>();
  const perform = async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    try {
      await action();
      if (current) endSampleInterval();
      setEfficiency(undefined);
      useToastStore.getState().show(message);
    } catch (error) {
      reportError(error);
    } finally {
      setBusy(false);
    }
  };
  return <div className="column">
    <div className="columns">
      {data && <Summary data={data} current={current} />}
      <div className="column">
        <Panel title="记录管理" extra={<code>{serial}</code>}>
          {data ? <form className="actions" onSubmit={e => {
            e.preventDefault();
            void perform(() => store.setChargeEfficiency(serial, Number(efficiency)), '已保存充电效率');
          }}>
            <label htmlFor="efficiency">充电效率</label>
            <input id="efficiency" type="number" min="0.5" max="1" step="any" required
              value={efficiency ?? Number(data.chargeEfficiency.toFixed(4))} onChange={e => setEfficiency(e.target.value)} />
            <button disabled={busy || !efficiency}>保存</button>
          </form> : <p>这台设备还没有学习记录。</p>}
          <input ref={file} type="file" hidden accept="application/json,.json" onChange={e => {
            const selected = e.target.files?.[0];
            e.target.value = '';
            if (!selected) return;
            const action = mode.current;
            if (action === 'replace' && data && !confirm('用文件覆盖 ' + serial + ' 的学习记录？当前数据会保存为备份。')) return;
            void perform(async () => store.importData(serial, await selected.text(), action, capacity), '已导入学习记录');
          }} />
          <div className="actions record-actions">
            {data && <button onClick={() => download(serial, data)}>导出</button>}
            <button disabled={busy} onClick={() => { mode.current = 'merge'; file.current?.click(); }}>合并导入</button>
            <button disabled={busy} onClick={() => { mode.current = 'replace'; file.current?.click(); }}>覆盖导入</button>
            {data && <button className="danger" disabled={busy} onClick={() => {
              if (confirm('重置 ' + serial + ' 的学习记录？当前数据会保存为备份。')) {
                void perform(() => store.resetDevice(serial), '已重置学习记录');
              }
            }}>重置</button>}
          </div>
        </Panel>
        {copies.length > 0 && <Panel title="可恢复的备份">{copies.map(copy =>
          <Row key={copy.id} label={copy.reason + ' · ' + copy.data.configuredCapacityMwh + ' mWh'}
            detail={new Date(copy.savedAt).toLocaleString('zh-CN')}>
            <div className="actions">
              <button onClick={() => download(serial, copy.data, '-' + copy.savedAt)}>导出</button>
              <button disabled={busy || (!!capacity && capacity !== copy.data.configuredCapacityMwh)} onClick={() => {
                if (confirm('恢复此备份并保存当前记录？')) void perform(() => store.restore(serial, copy.id, capacity), '已恢复备份');
              }}>恢复</button>
            </div>
          </Row>)}</Panel>}
      </div>
    </div>
    {data && !!(data.dischargeTransitions.length || data.chargeTransitions.length) && <Charts record={data} />}
  </div>;
}

export default function Learn() {
  const { connected } = useBle();
  const { ready, devices, archives, error } = useBatteryLearnStore();
  const current = useDeviceStore(s => s.serialNumber);
  const [selection, setSelection] = useState<string>();
  const options = [...new Set([...(current ? [current] : []), ...Object.keys(devices), ...archives.map(copy => copy.serial)])];
  const serial = current ?? selection ?? options[0];
  if (error) return <p role="alert" className="error">学习记录已暂停读写，{error}</p>;
  if (!ready) return <p>正在读取学习记录…</p>;
  if (!serial) return <Panel title="暂无设备记录">
    {connected ? <p>需要设备序列号、容量和充放电读数才能开始学习。</p> :
      <div className="actions"><Connect /><ImportDevice select={setSelection} /></div>}
  </Panel>;
  return <div className="column">
    {!current && <div className="actions"><label htmlFor="learn-device">本地记录</label>
      <select id="learn-device" value={serial} onChange={e => setSelection(e.target.value)}>
        {options.map(id => <option key={id}>{id}</option>)}
      </select>
      {!connected && <ImportDevice select={setSelection} />}
    </div>}
    <Records serial={serial} key={serial} current={serial === current} />
  </div>;
}
