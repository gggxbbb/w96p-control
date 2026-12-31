import { FanDrawing } from '../fan/FanDrawing';
import { Connect } from './Connect';

export function Welcome() {
  return <section className="welcome">
    <div className="welcome-copy">
      <p className="model">WITRN <span>W96P / W66D</span></p>
      <h1>连接你的风扇</h1>
      <p>打开风扇和蓝牙，在设备列表中选择风扇。</p>
      <Connect />
    </div>
    <FanDrawing />
  </section>;
}
