import { Wind } from 'lucide-react';
import { useBle } from '../../hooks/useBle';
import { useDeviceStore } from '../../stores/device';
import { Row, Switch } from '../ui/Controls';

export function NatureSwitch() {
  const { busy, nature } = useBle();
  const supported = useDeviceStore(s => s.capabilities?.nature);
  const on = useDeviceStore(s => s.natureWindOn);
  if (!supported) return null;
  return <Row label={<><Wind />自然风</>} detail={on === undefined ? '等待读数' : undefined}>
    <Switch label="自然风" value={on} onChange={nature} disabled={busy} />
  </Row>;
}
