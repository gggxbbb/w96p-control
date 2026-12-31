import { Connect } from '../../components/connection/Connect';
import { Panel, Row } from '../../components/ui/Controls';
import { useBle } from '../../hooks/useBle';
import { useDeviceStore } from '../../stores/device';

export default function Firmware() {
  const { connected, deviceName } = useBle();
  const version = useDeviceStore(s => s.firmwareVersion);
  const serial = useDeviceStore(s => s.serialNumber);
  const compat = useDeviceStore(s => s.isCompatMode);
  return <Panel title="当前设备">
    {connected ? <>
      <Row label="名称">{deviceName}</Row>
      <Row label="固件版本">{version ?? '未取得'}</Row>
      <Row label="序列号">{serial ?? '未取得'}</Row>
      <Row label="电机数据格式">{compat === undefined ? '未识别' : compat ? '兼容模式' : '标准模式'}</Row>
    </> : <Connect />}
    <Row label="固件升级" detail="设备型号、固件匹配和中断恢复流程仍需真机验证。">
      <button disabled>暂不可用</button>
    </Row>
  </Panel>;
}
