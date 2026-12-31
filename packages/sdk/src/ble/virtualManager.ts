/** 用户主动选择的离线演示。演示数据与真机学习记录分开。 */

import type { IBleManager, BleState, BleSnapshot } from './types.js';
import type { BatteryInfo, PowerStatus, MotorInfo, PowerConfigRegs } from './parsers.js';
import type { PowReg } from './commands.js';
import { DEFAULT_CURVE } from '../lib/curvePresets.js';
import { defaultSpeeds } from './profiles.js';
import {
  calibrationBytes, capacityMwh, CURVE_LENGTH, MAX_TIMER_SECONDS, REGISTER_LOCK, speedBytes, integer, sleepDelay,
} from './capabilities.js';
import { checkInterval } from './session.js';

/** 定时器句柄（浏览器环境为 number，Node 环境为 Timeout 对象） */
type TimerHandle = ReturnType<typeof setInterval>;

export class VirtualManager implements IBleManager {
  onState?: (s: BleState, deviceName?: string, _isCompat?: boolean) => void;
  onSnapshot?: (snap: BleSnapshot) => void;
  onError?: (msg: string) => void;

  isCompatMode = false;

  /** 虚拟设备型号 */
  private virtualIsCompat = false;

  /** 内部状态 */
  private pollId: TimerHandle | null = null;
  private timerInterval: TimerHandle | null = null;
  private startTime = 0;

  /** 设备模拟状态 */
  private fanSpeed = 50;
  private timerRemainingSec = 0;
  private natureWindOn = false;
  private shutdownDelaySec = 60;
  private gearDownMode: 0 | 1 = 0;
  private speedCalib: [number, number, number, number] = [...defaultSpeeds(false)];
  private natureCurve: number[] = [...DEFAULT_CURVE];
  private batteryCapacityMwh = 18000;
  private powerConfigRegs: PowerConfigRegs = {
    powLevel: 75, powVer: 0, powSink: 1, powSrc: 1,
    powCoreTemp: 42,
    pow1A: 0x1C, pow1C: 0x00, pow1D: 0x00, pow1E: 0x00,
    pow2A: 0x00, pow2B: 0x10, pow2C: 0x04,
  };
  private powCOut = true;
  private powCIn = true;

  /** 自然风曲线播放位置 */
  private curvePosition = 0;

  /**
   * 设置虚拟设备型号
   * @param compat - true=W66D 兼容模式, false=W96P 完整模式
   */
  setVirtualProfile(compat: boolean) {
    this.virtualIsCompat = compat;
  }

  async connect(): Promise<void> {
    this.onState?.('connecting');
    this.startTime = Date.now();
    this.isCompatMode = this.virtualIsCompat;
    const name = this.virtualIsCompat ? '虚拟 W66D' : '虚拟 W96P';
    this.speedCalib = [...defaultSpeeds(this.isCompatMode)];
    this.fanSpeed = this.speedCalib[1];
    this.onState?.('connected', name, this.isCompatMode);
    this.readInitial();
  }

  /** 模拟初始读取 */
  private readInitial(): void {
    this.onSnapshot?.({
      deviceId: this.virtualIsCompat ? 'demo-w66d' : 'demo-w96p',
      fanSpeed: this.fanSpeed,
      capabilities: {
        gear: true, speed: true, timer: true, nature: true, shutdown: true, gearDown: true,
        calibration: true, readCurve: true, writeCurve: true, saveCurve: false,
        turbo: false, readTurbo: false, turboTimeMax: 0, light: false, bleName: false,
        bleSn: false, battery: false, power: false, registers: true,
      },
      timerRemainingSec: this.timerRemainingSec,
      speedCalib: this.speedCalib,
      natureWindOn: this.natureWindOn,
      gearDownMode: this.gearDownMode,
      shutdownDelaySec: this.shutdownDelaySec,
      natureCurve: [...this.natureCurve],
      natureCurveReadAt: Date.now(),
      powerConfig: { ...this.powerConfigRegs },
      isCompatMode: this.isCompatMode,
    });
  }

  startPolling(intervalMs: number): void {
    checkInterval(intervalMs);
    if (this.pollId !== null) clearInterval(this.pollId);
    this.pollId = setInterval(() => { void this.pollOnce(); }, intervalMs);
    if (this.timerInterval !== null) clearInterval(this.timerInterval);
    this.timerInterval = setInterval(() => {
      if (this.timerRemainingSec > 0) {
        this.timerRemainingSec--;
      }
    }, 1000);
  }

  stopPolling(): void {
    if (this.pollId !== null) { clearInterval(this.pollId); this.pollId = null; }
    if (this.timerInterval !== null) { clearInterval(this.timerInterval); this.timerInterval = null; }
  }

  /** 模拟一次轮询：生成虚拟传感器数据 */
  private async pollOnce(): Promise<void> {
    const t = (Date.now() - this.startTime) / 1000;

    const batCycle = Math.sin(t / 10);
    const isCharging = batCycle > 0;
    const batCurrent = Math.round(batCycle * 500);
    const batVoltage = 3700 + Math.round(batCycle * 50);
    const battery: BatteryInfo = {
      voltageMv: batVoltage,
      currentMa: batCurrent,
      capacityMwh: this.batteryCapacityMwh,
    };

    const powerStatus: PowerStatus = {
      vbusVmV: isCharging ? 5000 : 0,
      vbusCurMa: isCharging ? 1000 : 0,
      vbusConnected: isCharging,
      powC: isCharging ? 1 : 0,
      powSta: isCharging ? 1 : batCurrent < 0 ? 2 : 0,
      powCOut: this.powCOut,
      powCIn: this.powCIn,
    };

    let currentSpeed: number;
    if (this.natureWindOn) {
      currentSpeed = this.natureCurve[this.curvePosition % CURVE_LENGTH];
      this.curvePosition++;
      currentSpeed = Math.max(0, Math.min(100, currentSpeed));
    } else {
      currentSpeed = this.fanSpeed;
    }

    const motorCurrent = Math.max(0, Math.round(currentSpeed * 27 + (Math.random() - 0.5) * 50));
    const motor: MotorInfo = {
      currentMa: motorCurrent,
      voltageMv: this.isCompatMode ? undefined : 4800 + Math.round(Math.sin(t / 5) * 50),
    };

    this.onSnapshot?.({
      fanSpeed: currentSpeed,
      battery,
      powerStatus,
      motor,
      powerConfig: { ...this.powerConfigRegs },
      natureWindOn: this.natureWindOn,
      gearDownMode: this.gearDownMode,
      timerRemainingSec: this.timerRemainingSec,
    });
  }

  async readTimer(): Promise<number> { return this.timerRemainingSec; }
  async readNatureCurve(): Promise<number[]> { return [...this.natureCurve]; }
  async readBatteryCapacity(): Promise<number> { return this.batteryCapacityMwh; }

  async writeGear(gear: 0 | 1 | 2 | 3 | 4): Promise<void> {
    integer(gear, 0, 4, '档位');
    if (gear === 0) {
      this.fanSpeed = 0;
    } else {
      this.fanSpeed = this.speedCalib[gear - 1];
    }
    this.natureWindOn = false;
    this.onSnapshot?.({ fanSpeed: this.fanSpeed, gear, natureWindOn: false });
  }

  async writeFanSpeed(pct: number): Promise<void> {
    this.fanSpeed = integer(pct, 0, 100, '风速');
    if (this.natureWindOn) this.natureWindOn = false;
    this.onSnapshot?.({ fanSpeed: pct, gear: undefined, natureWindOn: false });
  }

  async writeNatureWind(on: boolean): Promise<void> {
    this.natureWindOn = on;
    this.curvePosition = 0;
    this.onSnapshot?.({ natureWindOn: on, gear: undefined });
  }

  async writeTimer(sec: number): Promise<void> {
    this.timerRemainingSec = integer(sec, 0, MAX_TIMER_SECONDS, '定时秒数');
    this.onSnapshot?.({ timerRemainingSec: this.timerRemainingSec });
  }

  async writeShutdownDelay(sec: number): Promise<void> {
    this.shutdownDelaySec = sleepDelay(sec);
    this.onSnapshot?.({ shutdownDelaySec: this.shutdownDelaySec });
  }

  async writeGearDownMode(mode: 0 | 1): Promise<void> {
    integer(mode, 0, 1, '降档模式');
    this.gearDownMode = mode;
    this.onSnapshot?.({ gearDownMode: mode });
  }

  async writeSpeedCalib(speeds: [number, number, number, number]): Promise<void> {
    this.speedCalib = Array.from(calibrationBytes(speeds)) as [number, number, number, number];
    this.onSnapshot?.({ speedCalib: [...this.speedCalib] });
  }

  async writeNatureCurve(points: number[]): Promise<void> {
    this.natureCurve = Array.from(speedBytes(points, CURVE_LENGTH));
    this.onSnapshot?.({ natureCurve: [...this.natureCurve], natureCurveReadAt: Date.now() });
  }

  async writeBatteryCapacity(mah: number, v: number): Promise<void> {
    this.batteryCapacityMwh = capacityMwh(mah, v);
  }

  async writePowCOut(enable: boolean): Promise<void> { this.powCOut = enable; }
  async writePowCIn(enable: boolean): Promise<void> { this.powCIn = enable; }

  async readNatureWindSum?(): Promise<number> { return this.natureCurve.length; }
  async readNatureWindTime?(): Promise<number> { return 3600; }
  async writePowCHi(_enable: boolean): Promise<void> { throw new Error(REGISTER_LOCK); }
  async writeNatureWindCtrl(_op: 1 | 2): Promise<void> { throw new Error('演示模式仅支持临时应用曲线'); }
  async writeBatteryClr(): Promise<void> { throw new Error('演示模式没有设备统计'); }
  async writePowerClr(): Promise<void> { throw new Error('演示模式没有设备统计'); }
  async writePowSwitch(_reg: PowReg, _bit: number, _enable: boolean, _inverted: boolean): Promise<void> {
    throw new Error(REGISTER_LOCK);
  }
  async writePowRegister(_reg: PowReg, _byte: number): Promise<void> { throw new Error(REGISTER_LOCK); }

  disconnect(): void {
    this.stopPolling();
    this.onState?.('idle');
  }
}
