import { BleManager, DeviceSession, VirtualManager, type BleMetricsCollector, type IBleManager } from '@gggxbbb/w96p-ble-sdk';
import { useBleMetrics } from '../stores/bleMetrics';
import { useConnectionStore } from '../stores/connection';
import { useCurveStore } from '../stores/curve';
import { endSampleInterval, useDeviceStore } from '../stores/device';
import { useSettingsStore } from '../stores/settings';
import { errorText, reportError, useToastStore } from '../stores/toast';

const session = new DeviceSession(useSettingsStore.getState().pollIntervalMs);
let generation = 0;

session.onSnapshot(snapshot => useDeviceStore.setState(snapshot, true));
session.onState(state => {
  const previous = useConnectionStore.getState();
  const ended = state.state === 'error' || state.state === 'idle';
  useConnectionStore.setState({
    ...state, error: undefined,
    ...(ended && { busy: false, demo: false }),
  });
  if (ended) {
    endSampleInterval();
    useBleMetrics.getState().endSession();
  }
  if (state.state === 'idle' && previous.connected) useToastStore.getState().show('设备已断开');
  if (state.connected && !previous.connected) {
    const id = session.snapshot.deviceId;
    const key = previous.demo ? 'demo:' + state.deviceName : 'device:' + (id ?? crypto.randomUUID());
    useCurveStore.getState().select(key, state.deviceName ?? '蓝牙风扇');
  }
});
session.onError(message => {
  if (session.sessionState.state !== 'connecting') reportError(message);
});

function metricsFor(id: number): BleMetricsCollector {
  const active = () => id === generation &&
    (session.sessionState.connected || session.sessionState.state === 'connecting');
  return {
    recordOp: op => { if (active()) useBleMetrics.getState().recordOp(op); },
    recordSnapshot: snap => { if (active()) useBleMetrics.getState().recordSnapshot(snap); },
    setSchedulerState: state => { if (active()) useBleMetrics.getState().setSchedulerState(state); },
  };
}

async function connect(profile?: 'W96P' | 'W66D') {
  if (session.sessionState.connected || session.sessionState.state === 'connecting') return;
  const id = ++generation;
  useBleMetrics.getState().reset();
  useConnectionStore.setState({ demo: !!profile, error: undefined });
  try {
    if (profile) {
      const manager = new VirtualManager();
      manager.setVirtualProfile(profile === 'W66D');
      await session.connect(manager);
    } else {
      await session.connect(new BleManager(undefined, metricsFor(id)));
    }
  } catch (error) {
    if (id === generation) useConnectionStore.setState({ error: errorText(error), demo: false });
  }
}

function disconnect() {
  generation++;
  session.disconnect();
}

export function updatePolling() {
  if (document.hidden) endSampleInterval();
  session.setPolling(useSettingsStore.getState().pollIntervalMs, !document.hidden);
}

async function command(action: (manager: IBleManager) => Promise<unknown>, message: string) {
  if (useConnectionStore.getState().busy) {
    reportError('请等待当前设备操作完成');
    return false;
  }
  const id = generation;
  useConnectionStore.setState({ busy: true });
  try {
    await action(session.requireManager());
    if (id !== generation || !session.sessionState.connected) return false;
    useToastStore.getState().show(message);
    return true;
  } catch (error) {
    if (id === generation) reportError(error);
    return false;
  } finally {
    if (id === generation) useConnectionStore.setState({ busy: false });
  }
}

function unavailable(): never { throw new Error('当前设备不支持这项操作'); }

const actions = {
  connect, disconnect,
  gear: (level: 0 | 1 | 2 | 3 | 4) => command(m => m.writeGear(level),
    session.snapshot.gear === undefined && level > 0 ? '已发送档位指令' : '已确认档位'),
  speed: (pct: number) => command(m => m.writeFanSpeed(pct), '已确认风速 ' + pct + '%'),
  nature: (on: boolean) => command(m => m.writeNatureWind(on), on ? '已确认开启自然风' : '已确认关闭自然风'),
  timer: (seconds: number) => command(m => m.writeTimer(seconds), seconds ? '已确认关机定时' : '已确认取消定时'),
  delay: (seconds: number) => command(m => m.writeShutdownDelay(seconds), '已确认休眠时间'),
  gearDown: (on: boolean) => command(m => m.writeGearDownMode(on ? 1 : 0), '已确认降档设置'),
  calibrate: (speeds: [number, number, number, number]) => command(m => m.writeSpeedCalib(speeds), '已确认四档风速'),
  turbo: (on: boolean) => command(m => m.writeTurbo?.(on) ?? unavailable(),
    session.snapshot.capabilities?.readTurbo ? '已确认 Turbo 状态' : '已发送 Turbo 指令'),
  turboTime: (seconds: number) => command(m => m.writeTurboTime?.(seconds) ?? unavailable(), '已确认 Turbo 时间'),
  light: (level: number) => command(m => m.writeLight?.(level) ?? unavailable(),
    session.snapshot.lightLevel === undefined ? '已发送亮度指令' : '已确认亮度'),
  rename: (name: string) => command(m => m.writeBleName?.(name) ?? unavailable(), '已发送蓝牙名称'),
  showSerial: (on: boolean) => command(m => m.writeBleSn?.(on) ?? unavailable(), '已确认序列号显示设置'),
  readCurve: () => command(m => m.readNatureCurve(), '已读取设备曲线'),
  writeCurve: (points: number[]) => command(m => m.writeNatureCurve(points), '已逐点确认设备曲线'),
  saveCurve: () => command(m => m.writeNatureWindCtrl(1), '已发送曲线保存指令'),
  restoreCurve: () => command(m => m.writeNatureWindCtrl(2), '已发送恢复指令并读取设备曲线'),
  setCapacity: (mah: number, voltage: number) => command(m => m.writeBatteryCapacity(mah, voltage), '已确认电池容量'),
  clearBattery: () => command(m => m.writeBatteryClr(), '已发送电池计数清零指令'),
  input: (on: boolean) => command(m => m.writePowCIn(on), '已确认 USB-C 输入设置'),
  output: (on: boolean) => command(m => m.writePowCOut(on), '已确认 USB-C 输出设置'),
};

export function useBle() {
  const connection = useConnectionStore();
  return { ...connection, ...actions };
}
