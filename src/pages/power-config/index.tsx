import { REGISTER_LOCK, describePowerRegisters } from '@gggxbbb/w96p-ble-sdk';
import { Connect } from '../../components/connection/Connect';
import { Panel, Row } from '../../components/ui/Controls';
import { useBle } from '../../hooks/useBle';
import { useDeviceStore } from '../../stores/device';

export default function Registers() {
  const { connected } = useBle();
  const data = useDeviceStore(s => s.powerConfig);
  const supported = useDeviceStore(s => s.capabilities?.registers);
  return <Panel title="寄存器读数" extra="只读">
    <p>{REGISTER_LOCK}。</p>
    {!connected ? <Connect /> : !data ? <p>{supported ? '等待读数' : '当前设备未提供寄存器读数'}</p>
      : <>
        <p>按 W96P 协议解释各位。实际供电状态请查看电源页。</p>
        {describePowerRegisters(data).map(({ reg, title, byte, fields }) =>
          <details key={reg} className="row-details register">
            <summary>{title} <code>0x{byte.toString(16).padStart(2, '0').toUpperCase()}</code></summary>
            {fields.map(field => <Row key={field.key} label={field.label}><span>{field.value}</span></Row>)}
          </details>)}
      </>}
  </Panel>;
}
