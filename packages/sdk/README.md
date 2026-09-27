# @gggxbbb/w96p-ble-sdk

用于 W96P、W66D 风扇的 BLE 协议 SDK，提供设备管理、状态解析、命令编码、虚拟设备和自然风曲线算法。SDK 无外部运行时依赖，不包含 React 组件或 Zustand store。

## 安装与运行条件

```bash
npm install @gggxbbb/w96p-ble-sdk
```

当前包入口为 `src/index.ts`，直接导出 TypeScript 源码。接入项目需要能够处理 TypeScript 的构建工具或运行环境。

浏览器端默认使用 `WebBluetoothTransport`，需要可用的 Web Bluetooth 接口。Node.js 接入需要注入传输实现，可参考仓库内的 [NodeTransport](../cli/src/core/nodeTransport.ts)。

## 连接和控制设备

先注册回调，再由用户点击按钮触发连接。连接状态变为 `connected` 后启动轮询；初始配置、版本和序列号会继续异步读取。

```ts
import { BleManager } from '@gggxbbb/w96p-ble-sdk';

const manager = new BleManager();

manager.onSnapshot = (snapshot) => {
  if (snapshot.fanSpeed !== undefined) {
    console.log('风速百分比：', snapshot.fanSpeed);
  }
  if (snapshot.battery) {
    console.log('电池电压（mV）：', snapshot.battery.voltageMv);
  }
};
manager.onState = (state, name) => {
  console.log('连接状态：', state, name);
  if (state === 'connected') manager.startPolling(1000);
};
manager.onError = (message) => console.error(message);

// 在应用的连接按钮点击回调中调用。
export async function connectFan() {
  await manager.connect();
}

// 仅在已连接时调用。
export async function setFanSpeed(percent: number) {
  await manager.writeFanSpeed(percent);
}

export function disconnectFan() {
  manager.disconnect();
}
```

`onSnapshot` 返回增量数据，调用方需要合并快照。SDK 不会替调用方保存界面状态。

`connect()` 会捕获连接错误并发送状态与错误回调，不能仅凭 Promise 完成判断连接成功。部分写方法失败后回滚快照或记录日志，并不向调用方抛出错误。需要确认设备最终状态时，应查看后续快照或调用相应读取方法。

`disconnect()` 会清空回调；复用同一实例重连时，须先重新注册回调。

## 常用操作

以下参数是 SDK 接口的单位和形状；调用方仍需按设备能力校验输入。

| 方法 | 参数或返回值 |
| --- | --- |
| `writeFanSpeed(percent)` | 风速百分比，0～100 |
| `writeGear(gear)` | 0 表示关闭，1～4 表示档位 |
| `writeTimer(seconds)` | 定时秒数，0 表示取消 |
| `readTimer()` | 返回剩余秒数 |
| `writeNatureWind(enabled)` | 自然风开关 |
| `writeNatureCurve(points)` | 恰好 128 个曲线点 |
| `readNatureCurve()` | 返回设备曲线 |
| `writeSpeedCalib(speeds)` | 4 个档位校准值组成的元组 |
| `writeBatteryCapacity(mah, voltage)` | 容量与标称电压，内部转换为 mWh |
| `readBatteryCapacity()` | 返回设备容量，单位为 mWh |
| `startPolling(intervalMs)` | 启动轮询，间隔单位为 ms |
| `stopPolling()` | 停止后续轮询 |

完整接口见 [`IBleManager`](src/ble/types.ts)。Turbo、灯光和蓝牙广播配置属于可选能力；不能仅凭方法存在就认定设备支持。

## 注入传输实现

`GattTransport.requestDevice` 返回 `GattDevice`，设备对象继续提供 GATT 服务器、服务、特征和事件接口。完整契约见 [transport.ts](src/ble/transport.ts)。

```ts
import { BleManager } from '@gggxbbb/w96p-ble-sdk';
import type { GattTransport } from '@gggxbbb/w96p-ble-sdk';

export function createManager(transport: GattTransport) {
  return new BleManager(transport);
}
```

自定义传输只负责平台适配。协议命令、解析和调度仍由 SDK 处理。新增 GATT 操作必须通过 `GattScheduler`，优先级依次为写入、显式读取、轮询。

## 收集诊断指标

默认的 `NoOpMetricsCollector` 不保存指标。需要记录操作耗时和队列状态时，可注入收集器：

```ts
import { BleManager } from '@gggxbbb/w96p-ble-sdk';
import type { BleMetricsCollector } from '@gggxbbb/w96p-ble-sdk';

const metrics: BleMetricsCollector = {
  recordOp: (operation) => console.log(operation),
  recordSnapshot: (snapshot) => console.log(snapshot),
  setSchedulerState: (state) => console.log(state),
};

const manager = new BleManager(undefined, metrics);
```

## 使用虚拟设备

虚拟设备适用于界面开发和流程调试，无需蓝牙硬件。它不能替代真实设备兼容性验证。

```ts
import { VirtualManager } from '@gggxbbb/w96p-ble-sdk';

const manager = new VirtualManager();
manager.setVirtualProfile(false); // false 为 W96P，true 为 W66D。
manager.onSnapshot = (snapshot) => console.log(snapshot);
await manager.connect();

// 调试结束后调用 manager.disconnect()。
```

## 合成自然风曲线

使用 `LayerConfig` 或默认图层创建配置，避免遗漏图层字段：

```ts
import {
  DEFAULT_LAYER,
  synthesizeLayers,
} from '@gggxbbb/w96p-ble-sdk';
import type { LayerConfig } from '@gggxbbb/w96p-ble-sdk';

const layers: LayerConfig[] = [
  { ...DEFAULT_LAYER, enabled: true, waveform: 'sine', amplitude: 30, frequency: 2 },
];
const curve = synthesizeLayers(128, layers);
```

`generateWaveSample` 和 `generateLayer` 用于波形采样；`applyEnvelope`、`synthesizeWithEnvelope` 用于包络调制；`DEFAULT_CURVE`、`PRESETS` 提供默认曲线和预设。具体参数见 [curvePresets.ts](src/lib/curvePresets.ts)。

## 其他导出

| 类别 | 主要导出 |
| --- | --- |
| 状态与接口 | `BleSnapshot`、`BleState`、`IBleManager` |
| 传输 | `GattTransport`、`GattDevice`、`GattServer`、`GattService`、`GattCharacteristic` |
| 解析 | `parseBatteryInfo`、`parsePowerStatus`、`parseMotorInfo`、`parsePowerConfig` |
| 命令 | `cmd`、`encodeCmd`、`SERVICES`、`CHARS` |
| 固件能力 | `compareVersion`、`getFeatures`、`FEATURE_DELTAS` |
| 型号 | `isCompatModel`、`defaultSpeeds`、`SPEED_RANGE` |
| 电源位域 | `POW_SWITCHES`、`POW_SEGS`、`REG_TITLES` |
| 调度与指标 | `GattScheduler`、`WriteQueue`、`BleMetricsCollector`、`OpRecord`、`SchedulerSnapshot` |

DFU 相关导出目前仍可用，但在 [包入口](src/index.ts) 中已标记为弃用，计划在后续版本移除。

## 版本与固件能力

现有版本系列中，`18.x.y` 对应固件 1.8 系列，`17.x.y` 对应固件 1.7 系列。SDK 版本号不能替代运行时能力判断。

当前功能表在固件 1.3 启用 Turbo、灯光和名称修改，在 1.5 增加双字节 Turbo 时间等能力并移除名称修改，在 1.7 增加 `BLE_SN`。未知版本或兼容模式会启用全部曾添加的功能标识，这不代表设备一定具有相应特征。

更多实现说明见 [BLE 通信架构](../../docs/ble-architecture.md) 和 [协议参考](../../docs/ble-protocol.md)。本包使用 [MIT 许可证](../../LICENSE)。
