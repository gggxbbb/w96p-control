# @gggxbbb/w96p-ble-sdk

W96P 和 W66D 蓝牙风扇的 TypeScript SDK。提供设备会话、GATT 调度、协议解析和自然风曲线算法。

**SDK 主版本跟随兼容固件系列。** `18.x.y` 对应固件 1.8，`17.x.y` 对应固件 1.7。
同一系列中的接口调整使用次版本号或修订号。连接后通过 `snapshot.capabilities` 判断当前设备可以执行哪些操作。

## 安装

```sh
npm install @gggxbbb/w96p-ble-sdk
```

工作区使用 TypeScript 源码。用 pnpm 打包后，ES 模块入口和类型声明分别为 `dist/index.js` 和 `dist/index.d.ts`。
浏览器需要支持 Web Bluetooth，在安全环境中由用户点击按钮发起连接。
Node.js 需要向 `BleManager` 注入实现了 `GattTransport` 的平台适配器。

## 管理连接

`DeviceSession` 负责启动轮询、合并当前连接的快照，并在断开时清空快照。下面的函数可以绑定到界面按钮。

```ts
import { BleManager, DeviceSession } from '@gggxbbb/w96p-ble-sdk';

const session = new DeviceSession(1000);
const stop = session.onSnapshot(({ fanSpeed, battery }) => {
  console.log(fanSpeed, battery?.voltageMv);
});
session.onError(message => console.error(message));

export async function connectFan() {
  await session.connect(new BleManager());
}

export async function setFanSpeed(percent: number) {
  await session.requireManager().writeFanSpeed(percent);
}

export function disconnectFan() {
  session.disconnect();
}

export function dispose() {
  stop();
  session.disconnect();
}
```

- `session.onState` 提供 `idle`、`connecting`、`connected`、`error` 四种状态。
  `onState`、`onSnapshot` 和 `onError` 均返回取消订阅函数。
- 风速读取成功后连接就绪。固件版本、序列号、曲线和电池数据陆续到达。字段值为 `undefined` 时显示缺失状态。
- 使用 `session.setPolling(1000, !document.hidden)` 同步轮询间隔和页面可见性。
  轮询间隔以毫秒为单位，从上一轮结束时计时。
- 直接使用 `BleManager` 时，`onSnapshot` 回调只提供增量。调用方负责合并数据、启动轮询和清理展示状态。

## 处理命令结果

调用方应当等待连接和读写方法返回的 Promise，并在界面或命令入口处理拒绝原因。
连接取消、缺少能力、参数无效、传输失败和回读不符都会抛出异常。
断开时正在执行和排队等待的操作均会收到取消错误。部分指令可能已经送达，请在重连后核实设备状态。

| 方法 | 约定 |
| --- | --- |
| `writeGear(gear)` | 0 表示关机，1 至 4 表示档位。支持读取档位时核对档位值 |
| `writeFanSpeed(percent)` | 0 至 100 的整数。手动操作会退出互斥模式 |
| `writeTimer(seconds)`、`readTimer()` | 定时范围为 0 至 65535 秒，0 表示取消。回读允许扣除通信耗时 |
| `writeShutdownDelay(seconds)` | 0 表示永不休眠，1 至 9 秒按 10 秒处理，最大 65535 秒 |
| `writeGearDownMode(mode)` | 0 逐级降档，1 直接关机 |
| `writeSpeedCalib(speeds)` | 按档位传入四个 0 至 100 的整数，后一档至少等于前一档 |
| `writeNatureWind(on)` | 切换自然风并回读开关 |
| `readNatureCurve()`、`writeNatureCurve(points)` | 恰好 128 个风速值。写入后逐点核对 |
| `writeNatureWindCtrl(op)` | 1 发送保存指令，2 发送恢复指令并重新读取曲线 |
| `writeBatteryCapacity(mah, voltage)` | 传入 mAh 和 V，以 mWh 写入并回读 |
| `readBatteryCapacity()` | 返回标称能量，单位为 mWh |
| `writePowCIn(on)`、`writePowCOut(on)` | 读取对应开关，写入 USB-C 输入或输出设置并核对结果 |

固件 1.3 起提供 Turbo 和亮度设置。1.3 和 1.4 支持修改蓝牙名称。
1.5 起支持读取 Turbo 状态、剩余时间和双字节时长，1.7 起支持广播序列号开关。
设置时长前检查 `turboTimeMax`，0 表示暂不可写。只写特征的成功结果表示指令已经发送。

`describePowerRegisters` 用于展示电源寄存器。寄存器写入和高压输入配置会返回受限错误。
固件信息由会话自动查询，已弃用的 `DfuManager` 仅允许查询版本和序列号。

## 传输与诊断

`GattTransport.requestDevice` 返回 `GattDevice`。平台适配器提供服务发现、特征属性、通知和断开事件。
适配器返回的 `DataView` 应保留真实偏移与长度。
GATT 操作按写入、显式读取、轮询的优先级串行执行。

```ts
import { BleManager, type BleMetricsCollector, type GattTransport } from '@gggxbbb/w96p-ble-sdk';

export function createManager(transport: GattTransport) {
  const metrics: BleMetricsCollector = {
    recordOp: operation => console.log(operation),
    recordSnapshot: queues => console.log(queues),
    setSchedulerState: state => console.log(state),
  };
  return new BleManager(transport, metrics);
}
```

`VirtualManager` 供应用展示演示设备。实际兼容性需要按型号和固件在真机上验证。

## 生成自然风曲线

```ts
import { CURVE_LENGTH, DEFAULT_LAYER, synthesizeLayers } from '@gggxbbb/w96p-ble-sdk';

const points = synthesizeLayers(CURVE_LENGTH, [
  { ...DEFAULT_LAYER, waveform: 'sine', amplitude: 30, frequency: 2 },
]);
```

`PRESETS` 提供平滑、安静和强劲三种预设。`synthesizeWithEnvelope` 支持带包络的多层合成。

[协议参考](https://github.com/gggxbbb/w96p-control/blob/main/docs/ble-protocol.md)
· [通信架构](https://github.com/gggxbbb/w96p-control/blob/main/docs/ble-architecture.md)
· [MIT 许可证](LICENSE)
