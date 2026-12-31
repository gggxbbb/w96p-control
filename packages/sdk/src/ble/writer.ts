import { integer, REGISTER_LOCK } from './capabilities.js';
import { cmd, encodeCmd, type PowReg } from './commands.js';
import type { BleMetricsCollector } from './metrics.js';
import { readRegister } from './parsers.js';
import type { GattScheduler } from './scheduler.js';
import type { GattCharacteristic } from './transport.js';
import { CHARS } from './uuids.js';

export function registerValue(view: DataView, reg: PowReg, offset: number, width: number, value: number) {
  const current = readRegister(view, reg);
  integer(offset, 0, 7, '位偏移');
  integer(width, 1, 8 - offset, '位宽');
  const mask = (1 << width) - 1;
  integer(value, 0, mask, '寄存器字段');
  return (current & ~(mask << offset)) | (value << offset);
}

/** 只允许已取得真机回读证据的型号和固件使用寄存器写入。 */
const verifiedRegisters = new Set<string>();

export class WriteQueue {
  private scheduler?: GattScheduler;
  private metrics?: BleMetricsCollector;
  private natureWindOn = false;
  private nature?: GattCharacteristic;
  private register?: GattCharacteristic;
  private profile?: string;

  bindScheduler(scheduler: GattScheduler, metrics?: BleMetricsCollector) {
    this.scheduler = scheduler;
    this.metrics = metrics;
  }

  get natureChar() { return this.nature ?? null; }
  isNatureWindOn() { return this.natureWindOn; }
  setNatureWindChar(char: GattCharacteristic) { this.nature = char; }
  setNatureWindOn(on: boolean) { this.natureWindOn = on; }
  setRegChar(char: GattCharacteristic, profile?: string) {
    this.register = char;
    this.profile = profile;
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (!this.scheduler) return Promise.reject(new Error('写入队列尚未绑定设备'));
    return this.scheduler.enqueueWrite(task);
  }

  /** 供同一写入任务中的多个步骤使用。 */
  async rawWrite(char: GattCharacteristic, data: Uint8Array, _retries?: number): Promise<void> {
    if (this.scheduler?.getStats().current !== 'write') throw new Error('操作需要进入写入队列');
    if (char.uuid === CHARS.POWER_CONFIG && !verifiedRegisters.has(this.profile ?? '')) {
      throw new Error(REGISTER_LOCK);
    }
    const ts = performance.now();
    const op = { ts, type: 'write' as const, charId: char.uuid.slice(4, 8), size: data.byteLength };
    try {
      if (char.properties.writeWithoutResponse) await char.writeValueWithoutResponse(data);
      else if (char.properties.write) await char.writeValue(data);
      else throw new Error('设备特征不支持写入');
      this.metrics?.recordOp({ ...op, duration: performance.now() - ts });
    } catch (error) {
      this.metrics?.recordOp({ ...op, duration: performance.now() - ts, error: String(error) });
      throw error;
    }
  }

  async writeFanSpeed(char: GattCharacteristic, pct: number) {
    integer(pct, 0, 100, '风速');
    await this.enqueue(async () => {
      if (this.natureWindOn && this.nature) {
        await this.rawWrite(this.nature, Uint8Array.of(0));
        await new Promise(resolve => setTimeout(resolve, 100));
        this.natureWindOn = false;
      }
      await this.rawWrite(char, Uint8Array.of(pct));
    });
  }

  writeRegisterBit(reg: PowReg, bit: number, value: boolean) {
    return this.writeRegisterField(reg, bit, 1, Number(value));
  }

  async writeRegisterField(reg: PowReg, offset: number, width: number, value: number) {
    const char = this.register;
    if (!char || char.uuid !== CHARS.POWER_CONFIG || !verifiedRegisters.has(this.profile ?? '')) {
      throw new Error(REGISTER_LOCK);
    }
    await this.enqueue(async () => {
      const before = await char.readValue();
      const next = registerValue(before, reg, offset, width, value);
      await this.rawWrite(char, encodeCmd(cmd.setRegister(reg, next)));
      if (this.scheduler?.getStats().current !== 'write') throw new Error('连接已结束');
      const after = await char.readValue();
      if (readRegister(after, reg) !== next) throw new Error('电源配置回读不一致');
    });
  }
}
