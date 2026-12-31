import type { BleSnapshot, BleState, IBleManager } from './types.js';

export interface SessionState {
  state: BleState;
  deviceName?: string;
  connected: boolean;
  isCompat: boolean;
}

type Listener<T> = (value: T) => void;

function subscribe<T>(listeners: Set<Listener<T>>, fn: Listener<T>) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** 合并同一次连接的快照。网页和命令行使用同一套连接与轮询规则。 */
export class DeviceSession {
  private manager?: IBleManager;
  private current: BleSnapshot = {};
  private state: SessionState = { state: 'idle', connected: false, isCompat: false };
  private readonly snapshots = new Set<Listener<BleSnapshot>>();
  private readonly states = new Set<Listener<SessionState>>();
  private readonly errors = new Set<Listener<string>>();
  private pollMs: number;
  private visible = true;

  constructor(pollMs = 500) {
    this.pollMs = checkInterval(pollMs);
  }

  get snapshot() { return this.current; }
  get sessionState() { return this.state; }
  onSnapshot(fn: Listener<BleSnapshot>) { return subscribe(this.snapshots, fn); }
  onState(fn: Listener<SessionState>) { return subscribe(this.states, fn); }
  onError(fn: Listener<string>) { return subscribe(this.errors, fn); }

  requireManager(): IBleManager {
    if (!this.manager || !this.state.connected) throw new Error('未连接设备，请先连接风扇');
    return this.manager;
  }

  setPolling(intervalMs: number, visible = true) {
    if (intervalMs === this.pollMs && visible === this.visible) return;
    this.pollMs = checkInterval(intervalMs);
    this.visible = visible;
    if (!this.state.connected) return;
    if (visible) this.manager!.startPolling(this.pollMs);
    else this.manager!.stopPolling();
  }

  async connect(manager: IBleManager): Promise<void> {
    if (this.manager) throw new Error('已有进行中的连接，请先断开设备');
    this.manager = manager;
    const active = () => this.manager === manager && manager.onSnapshot === receive;
    const receive = (partial: BleSnapshot) => {
      if (!active()) return;
      this.publish({ ...this.current, ...partial });
      if (active() && this.state.connected && partial.isCompatMode !== undefined &&
          this.state.isCompat !== partial.isCompatMode) {
        this.setState('connected', this.state.deviceName, partial.isCompatMode);
      }
    };
    manager.onSnapshot = receive;
    manager.onState = (state, name, isCompat) => {
      if (!active()) return;
      if (state === 'idle' || state === 'error') {
        this.detach(state);
      } else if (state === 'connected') {
        this.setState(state, name, isCompat);
      }
    };
    manager.onError = message => {
      if (active()) for (const fn of this.errors) fn(message);
    };
    try {
      this.setState('connecting');
      if (!active()) throw new Error('连接已取消');
      await manager.connect();
      if (!active() || !this.state.connected) throw new Error('连接未完成或已取消');
      if (this.visible) manager.startPolling(this.pollMs);
    } catch (error) {
      if (active()) this.disconnectManager('error');
      throw error;
    }
  }

  disconnect(): void {
    this.disconnectManager('idle');
  }

  private disconnectManager(state: 'idle' | 'error') {
    const manager = this.manager;
    this.detach(state);
    manager?.disconnect();
  }

  private detach(state: 'idle' | 'error') {
    if (this.manager) {
      this.manager.onSnapshot = undefined;
      this.manager.onState = undefined;
      this.manager.onError = undefined;
      this.manager.stopPolling();
      this.manager = undefined;
    }
    this.publish({});
    this.setState(state);
  }

  private setState(state: BleState, deviceName?: string, isCompat = false) {
    this.state = { state, deviceName, connected: state === 'connected', isCompat };
    for (const fn of this.states) fn(this.state);
  }

  private publish(snapshot: BleSnapshot) {
    this.current = snapshot;
    for (const fn of this.snapshots) fn(snapshot);
  }
}

export function checkInterval(ms: number) {
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms > 2_147_483_647) {
    throw new RangeError('轮询间隔必须是有效的正整数毫秒数');
  }
  return ms;
}
