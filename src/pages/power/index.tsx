import { useState } from 'react';
import { BatteryCharging, CircuitBoard, History, Cog, Plug } from 'lucide-react';
import { details } from '../../app/routes';
import { Connect } from '../../components/connection/Connect';
import { PageLink, Panel, Row, Switch } from '../../components/ui/Controls';
import { Readings } from '../../components/ui/Readings';
import { useBatteryLearn } from '../../hooks/useBatteryLearn';
import { useBle } from '../../hooks/useBle';
import { duration, powerReadings } from '../../lib/readings';
import { useBatteryLearnStore } from '../../stores/batteryLearn';
import { useDeviceStore } from '../../stores/device';

function Capacity() {
  const { setCapacity, clearBattery, busy } = useBle();
  const [mah, setMah] = useState('');
  const [voltage, setVoltage] = useState('');
  const error = useBatteryLearnStore(s => s.error);
  const ready = useBatteryLearnStore(s => s.ready);
  const mwh = Math.round(Number(mah) * Number(voltage));
  return <details className="row-details">
    <summary>容量与设备统计</summary>
    <form className="actions" onSubmit={async e => {
      e.preventDefault();
      if (!confirm('将设备容量设置为 ' + mwh + ' mWh？容量变化后会另存当前学习记录。')) return;
      if (await setCapacity(Number(mah), Number(voltage))) {
        setMah('');
        setVoltage('');
      }
    }}>
      <input aria-label="标称容量" type="number" required min={100} max={50000} placeholder="容量"
        value={mah} onChange={e => setMah(e.target.value)} />mAh
      <input aria-label="标称电压" type="number" required min={3} max={30} step="0.01" placeholder="电压"
        value={voltage} onChange={e => setVoltage(e.target.value)} />V
      <button disabled={busy || !ready || !!error}>设置容量</button>
    </form>
    <button className="quiet danger" disabled={busy} onClick={() => {
      if (confirm('清空风扇上的累计充放电统计？此操作无法撤销。')) void clearBattery();
    }}>清空设备统计</button>
  </details>;
}

function BatteryPanel() {
  const battery = useDeviceStore(s => s.battery);
  const powerStatus = useDeviceStore(s => s.powerStatus);
  const writable = useDeviceStore(s => s.capabilities?.battery);
  const learned = useBatteryLearn();
  const power = powerReadings({ battery, powerStatus });
  const status = ['停止', '充电中', '放电中'][powerStatus?.powSta ?? -1];
  return <Panel title={<><BatteryCharging />电池</>} extra={status}>
    <Readings items={[
      ['电压', milli(battery?.voltageMv, 'V')], ['原始电流', unit(battery?.currentMa, 'mA')],
      ['功率', milli(power.batteryMw, 'W')], ['温度', unit(battery?.tempC, '℃')],
      ['标称容量', unit(battery?.capacityMwh, 'mWh')], ['剩余容量', unit(power.reported, 'mWh')],
      ['累计充电', unit(battery?.chgMwh, 'mWh')], ['累计放电', unit(battery?.dchgMwh, 'mWh')],
      ['充电时间', unit(battery?.chgTimeS, '秒')], ['放电时间', unit(battery?.dchgTimeS, '秒')],
    ]} />
    <table className="charge-table"><thead><tr><th>电量依据</th><th>电量</th><th>预计续航</th></tr></thead>
      <tbody>{([
        ['设备报告', power.reportedPct, power.reported],
        ['电压估算', power.pct, power.estimated],
        ['学习估算', learned?.socPct, learned?.remainingMwh],
      ] as const).map(([label, pct, mwh]) => <tr key={label}><td>{label}</td>
        <td>{unit(pct, '%')}</td><td>{duration(power.eta(mwh))}</td></tr>)}
      </tbody>
    </table>
    {writable && !!battery?.capacityMwh && <Capacity />}
  </Panel>;
}

function PortPanel() {
  const port = useDeviceStore(s => s.powerStatus);
  const writable = useDeviceStore(s => s.capabilities?.power);
  const { input, output, busy } = useBle();
  const { vbusMw } = powerReadings({ powerStatus: port });
  const connected = port?.vbusConnected;
  return <Panel title={<><Plug />USB-C 供电</>} extra={port && (connected ? '已接入' : '未接入')}>
    <Readings items={[
      ['电压', milli(connected ? port.vbusVmV : undefined, 'V')],
      ['电流', unit(connected ? port.vbusCurMa : undefined, 'mA')],
      ['功率', milli(vbusMw, 'W')],
    ]} />
    {port?.powCIn !== undefined && <Row label="允许输入">
      <Switch label="允许输入" disabled={!writable || busy} value={port.powCIn} onChange={on => {
        if (on || confirm('关闭 USB-C 输入会中断设备充电，继续关闭？')) void input(on);
      }} />
    </Row>}
    {port?.powCOut !== undefined && <Row label="允许输出">
      <Switch label="允许输出" disabled={!writable || busy} value={port.powCOut} onChange={on => {
        if (on || confirm('关闭 USB-C 输出会中断对外供电，继续关闭？')) void output(on);
      }} />
    </Row>}
  </Panel>;
}

function MotorPanel() {
  const motor = useDeviceStore(s => s.motor);
  const battery = useDeviceStore(s => s.battery);
  const { motorEstimated, motorMw } = powerReadings({ motor, battery });
  return <Panel title={<><Cog />电机</>} extra={motor?.block === undefined ? undefined
    : motor.block ? <strong className="error">堵转</strong> : '正常'}>
    <Readings items={[
      ['电流', unit(motor?.currentMa, 'mA')], ['电压', milli(motor?.voltageMv, 'V')],
      [motorEstimated ? '估算功率' : '功率', milli(motorMw, 'W')],
    ]} />
    {motorEstimated && motorMw !== undefined && <small>功率按电池电压估算。</small>}
  </Panel>;
}

function unit(value: number | undefined, suffix: string) {
  return value === undefined ? '—' : value + ' ' + suffix;
}

function milli(value: number | undefined, suffix: string) {
  return value === undefined ? '—' : (value / 1000).toFixed(2) + ' ' + suffix;
}

export default function Power() {
  const { connected } = useBle();
  const error = useBatteryLearnStore(s => s.error);
  const chip = useDeviceStore(s => s.powerConfig);
  const links = <section className="panel">
    {error && <p role="alert" className="error">电池学习已暂停，{error}</p>}
    <PageLink page={details.learn} icon={<History />} />
    <PageLink page={details.registers} icon={<CircuitBoard />} />
  </section>;
  return <>
    <div className="page-head"><h1>电源</h1></div>
    <div className="columns">
      {connected ? <div className="column"><BatteryPanel />{links}</div>
        : <Panel title={<><BatteryCharging />查看设备电源状态</>}><Connect /></Panel>}
      {connected ? <div className="column">
        <PortPanel />
        <MotorPanel />
        {chip && <Panel title="电源芯片">
          <Readings items={[['电量原值', chip.powLevel], ['芯片温度', unit(chip.powCoreTemp, '℃')]]} />
        </Panel>}
      </div> : links}
    </div>
  </>;
}
