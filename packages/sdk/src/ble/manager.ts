import { capacityMwh, integer, REGISTER_LOCK, secondsBytes, sleepDelay } from './capabilities.js';
import { cmd, encodeCmd, type PowReg } from './commands.js';
import { confirmValue, setManual, setMode, setPort, setSpeeds, setTimer } from './controls.js';
import { DeviceLink } from './link.js';
import { NoOpMetricsCollector, type BleMetricsCollector } from './metrics.js';
import { checkInterval } from './session.js';
import type { GattTransport } from './transport.js';
import type { BleSnapshot, BleState, IBleManager } from './types.js';
import { ALL_OPTIONAL_SERVICES, CHARS, SERVICES } from './uuids.js';
import { WebBluetoothTransport } from './webTransport.js';

export type { BleState, BleSnapshot } from './types.js';

export class BleManager implements IBleManager {
  private readonly transport: GattTransport;
  private readonly metrics: BleMetricsCollector;
  private link?: DeviceLink;
  private cancelConnect?: () => void;
  private generation = 0;
  private polling?: AbortController;
  private timer?: ReturnType<typeof setTimeout>;
  isCompatMode = false;
  onState?: (state: BleState, deviceName?: string, isCompat?: boolean) => void;
  onSnapshot?: (snapshot: BleSnapshot) => void;
  onError?: (message: string) => void;

  constructor(transport: GattTransport = new WebBluetoothTransport(), metrics: BleMetricsCollector = new NoOpMetricsCollector()) {
    this.transport = transport;
    this.metrics = metrics;
  }

  async connect() {
    if (this.cancelConnect || this.link) throw new Error('设备已连接或正在连接');
    const generation = ++this.generation;
    const cancelled = Promise.withResolvers<null>();
    this.cancelConnect = () => cancelled.resolve(null);
    try {
      this.onState?.('connecting');
      if (this.generation !== generation) throw new Error('连接已取消');
      const device = await Promise.race([
        this.transport.requestDevice({
          filters: [{ services: [SERVICES.MAIN] }], optionalServices: ALL_OPTIONAL_SERVICES,
        }),
        cancelled.promise,
      ]);
      if (!device || this.generation !== generation) throw new Error('连接已取消');
      const link = new DeviceLink(device, this.metrics, partial => {
        if (generation !== this.generation) return;
        if (partial.isCompatMode !== undefined) this.isCompatMode = partial.isCompatMode;
        this.onSnapshot?.(partial);
      }, message => {
        if (generation === this.generation) this.onError?.(message);
      }, () => {
        if (generation === this.generation) this.disconnect();
      });
      this.link = link;
      await Promise.race([link.open(), cancelled.promise]);
      if (this.generation !== generation) throw new Error('连接已取消');
      this.cancelConnect = undefined;
      this.onState?.('connected', device.name ?? '蓝牙风扇', this.isCompatMode);
      if (this.link !== link) throw new Error('连接已取消');
      void link.configure().catch(error => {
        if (this.link === link) this.onError?.(String(error));
      });
    } catch (error) {
      if (this.generation !== generation) throw new Error('连接已取消', { cause: error });
      this.release();
      this.onError?.(error instanceof Error ? error.message : String(error));
      this.onState?.('error');
      throw error;
    }
  }

  private get connected() {
    if (!this.link || this.cancelConnect) throw new Error('未连接设备');
    return this.link;
  }

  private release() {
    this.generation++;
    this.stopPolling();
    this.cancelConnect?.();
    if (this.cancelConnect && !this.link) this.transport.cancelRequest?.();
    this.cancelConnect = undefined;
    this.isCompatMode = false;
    const link = this.link;
    this.link = undefined;
    link?.close();
  }

  disconnect() {
    this.release();
    this.onState?.('idle');
  }

  startPolling(intervalMs: number) {
    const link = this.connected;
    checkInterval(intervalMs);
    this.stopPolling();
    this.polling = new AbortController();
    const { signal } = this.polling;
    let nextConfig = 0;
    const tick = async () => {
      if (signal.aborted) return;
      const slow = performance.now() >= nextConfig;
      if (slow) nextConfig = performance.now() + 5000;
      try {
        await link.poll(slow, signal);
      } catch (error) {
        if (!signal.aborted) this.onError?.(String(error));
      }
      if (!signal.aborted) this.timer = setTimeout(tick, intervalMs);
    };
    void tick();
  }

  stopPolling() {
    this.polling?.abort();
    this.polling = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  async readTimer() { return this.connected.read('timerRemainingSec'); }
  async readNatureCurve() { return this.connected.read('natureCurve'); }
  async readNatureWindSum() { return this.connected.read('natureWindSum'); }
  async readNatureWindTime() { return this.connected.read('natureWindTime'); }
  async readBleSn() { return this.connected.read('bleSnEnabled'); }
  async readTurboCountdown() { return this.connected.read('turboCountdownSec'); }
  async readTurbo() { return Number(await this.connected.read('turboOn')); }
  async readTurboTime() { return this.connected.read('turboTimeSec'); }

  async readBatteryCapacity() {
    const { capacityMwh } = await this.connected.read('battery');
    if (!capacityMwh) throw new Error('设备未提供有效的标称容量');
    return capacityMwh;
  }

  async writeGear(gear: 0 | 1 | 2 | 3 | 4) { await setManual(this.connected, 'gear', gear); }
  async writeFanSpeed(pct: number) { await setManual(this.connected, 'speed', pct); }
  async writeNatureWind(on: boolean) { await setMode(this.connected, 'nature', on); }
  async writeTurbo(on: boolean) { await setMode(this.connected, 'turbo', on); }
  async writeTimer(sec: number) { await setTimer(this.connected, sec); }
  async writePowCOut(enable: boolean) { await setPort(this.connected, 'powCOut', enable); }
  async writePowCIn(enable: boolean) { await setPort(this.connected, 'powCIn', enable); }
  async writeNatureCurve(points: number[]) { await setSpeeds(this.connected, 'natureCurve', points); }
  async writeSpeedCalib(speeds: [number, number, number, number]) {
    await setSpeeds(this.connected, 'speedCalib', speeds);
  }

  async writeShutdownDelay(sec: number) {
    const delay = sleepDelay(sec);
    const data = secondsBytes(delay);
    await this.connected.command('shutdown', async io => {
      await io.write(CHARS.SHUTDOWN_DELAY, data);
      confirmValue(await io.read('shutdownDelaySec'), delay, '休眠时间');
    });
  }

  async writeGearDownMode(mode: 0 | 1) {
    integer(mode, 0, 1, '降档模式');
    await this.connected.command('gearDown', async io => {
      await io.write(CHARS.GEAR_DOWN_MODE, Uint8Array.of(mode));
      confirmValue(await io.read('gearDownMode'), mode, '降档模式');
    });
  }

  async writeNatureWindCtrl(op: 1 | 2) {
    integer(op, 1, 2, '曲线操作');
    await this.connected.command('saveCurve', async io => {
      await io.write(CHARS.NATURE_WIND_CTRL, cmd.natureWindCtrl(op));
      if (op === 2) {
        await new Promise(resolve => setTimeout(resolve, 300));
        await io.read('natureCurve');
      }
    });
  }

  async writeBatteryCapacity(mah: number, voltage: number) {
    const mwh = capacityMwh(mah, voltage);
    await this.connected.command('battery', async io => {
      if (!(await io.read('battery')).capacityMwh) throw new Error('设备未提供标称容量');
      await io.write(CHARS.BATTERY_INFO, encodeCmd(cmd.setBatteryCapacity(mwh)));
      confirmValue((await io.read('battery')).capacityMwh, mwh, '电池容量');
    });
  }

  async writeBatteryClr() {
    await this.connected.command('battery', async io => {
      await io.write(CHARS.BATTERY_INFO, encodeCmd(cmd.batClr()));
      await io.read('battery');
    });
  }

  async writePowerClr() {
    await this.connected.command('power', async io => {
      await io.write(CHARS.POWER_STATUS, encodeCmd(cmd.powClr()));
      await io.read('powerStatus');
    });
  }

  async writePowCHi(_enable: boolean): Promise<void> {
    throw new Error('此固件的高压输入控制尚未确认，仅支持读取');
  }

  async writePowSwitch(reg: PowReg, bit: number, enable: boolean, inverted: boolean) {
    await this.connected.writer.writeRegisterBit(reg, bit, inverted ? !enable : enable);
  }

  async writePowRegister(_reg: PowReg, _byte: number): Promise<void> {
    throw new Error(REGISTER_LOCK);
  }

  async writeTurboTime(sec: number) {
    const link = this.connected;
    await link.command('turboTimeMax', async io => {
      const data = secondsBytes(sec, link.capabilities.turboTimeMax);
      await io.write(CHARS.TURBO_TIME, data);
      const actual = await io.read('turboTimeSec');
      if (sec !== 0 || actual !== 199) confirmValue(actual, sec, 'Turbo 时间');
    });
  }

  async writeLight(value: number) {
    integer(value, 0, 4, '亮度');
    const link = this.connected;
    await link.command('light', async io => {
      await io.write(CHARS.LIGHT_OFF, Uint8Array.of(value));
      if (link.canRead('lightLevel')) confirmValue(await io.read('lightLevel'), value, '亮度');
    });
  }

  async writeBleName(name: string) {
    const trimmed = name.trim();
    if (!trimmed || /[,=\p{Cc}]/u.test(trimmed) || encodeCmd(trimmed).byteLength > 17) {
      throw new Error('蓝牙名称限 1 至 17 字节，请去掉逗号、等号和控制字符');
    }
    await this.connected.command('bleName', io => io.write(CHARS.BLE_NAME, encodeCmd(cmd.bleName(trimmed))));
  }

  async writeBleSn(enabled: boolean) {
    await this.connected.command('bleSn', async io => {
      await io.write(CHARS.BLE_NAME, encodeCmd(cmd.bleSn(enabled)));
      confirmValue(await io.read('bleSnEnabled'), enabled, '序列号显示设置');
    });
  }
}
