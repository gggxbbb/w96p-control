# BLE 通信架构

本文面向维护 SDK 和网页端的开发者，说明设备连接、状态更新和 GATT 调度的实现。字节布局与命令格式见 [BLE 协议参考](ble-protocol.md)。

## 模块职责

| 模块 | 职责 | 源码入口 |
| --- | --- | --- |
| React 组件 | 展示状态、接收用户输入 | [components](../src/components/) |
| `useBle` | 管理 SDK 实例，绑定回调并提供操作接口 | [useBle.ts](../src/hooks/useBle.ts) |
| Zustand store | 保存设备、连接、设置与诊断状态 | [stores](../src/stores/) |
| `BleManager` | 连接设备，组织读取、写入和轮询 | [manager.ts](../packages/sdk/src/ble/manager.ts) |
| `WriteQueue` | 组织写任务，处理重试和自然风互斥 | [writer.ts](../packages/sdk/src/ble/writer.ts) |
| `GattScheduler` | 串行执行写入、显式读取和轮询任务 | [scheduler.ts](../packages/sdk/src/ble/scheduler.ts) |
| `GattTransport` | 隔离底层蓝牙平台 | [transport.ts](../packages/sdk/src/ble/transport.ts) |

SDK 不依赖 React 或 Zustand。网页在 `src/stores/` 中保存状态，通过回调接收 SDK 数据；CLI 使用自己的会话层接入 SDK。

```mermaid
flowchart LR
    UI[React 组件] --> Hook[useBle]
    Hook --> Manager[BleManager]
    Manager --> Writer[WriteQueue]
    Writer --> Scheduler[GattScheduler]
    Manager --> Scheduler
    Scheduler --> Transport[GattTransport]
    Transport --> Device[蓝牙设备]
    Manager -->|onSnapshot / onState / onError| Hook
    Hook --> Stores[Zustand stores]
    Stores --> UI
```

## 连接与断开

`connect()` 按以下顺序建立连接：

1. 创建调度器并绑定写入队列。
2. 按主控服务 `FFF0` 筛选设备，连接 GATT 服务器。
3. 获取主控、电源和自然风服务。
4. 读取 `FFD3`，根据数据长度检测兼容模式。少于 5 字节时使用兼容模式，读取失败时也回退到兼容模式。
5. 缓存特征，尝试获取可选特征及 `FFC0`、`FEE0` 服务。
6. 绑定 DFU 通知并发送 `connected` 状态。
7. 等待 1,500 ms 后读取初始状态；初始读取流程结束后，再等待 500 ms 查询固件版本和序列号。

`connected` 表示连接已建立，不表示全部状态字段已经就绪。`connect()` 内部会捕获连接错误，并通过 `onState('error')` 和 `onError` 通知调用方。

`disconnect()` 停止轮询、移除 DFU 通知监听、销毁调度器并清理特征缓存，同时清空管理器的回调。复用实例重连时需要重新绑定回调。设备主动断开时，`gattserverdisconnected` 事件触发清理并发送 `idle` 状态。

网页端在切换真实设备和虚拟设备前，先移除旧实例回调并停止其活动，避免旧事件更新新连接的状态。

## 状态更新

[`BleSnapshot`](../packages/sdk/src/ble/types.ts) 是增量快照，包含风速、定时、自然风、档位校准、电池、电源、电机、固件版本和序列号等可选字段。一次回调可以只更新其中一部分。

网页通过 `useDeviceStore.setSnapshot` 合并快照：

- 普通字段直接替换。
- `battery`、`powerStatus`、`motor`、`powerConfig` 与已有对象浅合并。
- 收到断开状态时，设备 store 恢复初始值。

组件使用选择器读取所需字段，例如 `useDeviceStore((s) => s.fanSpeed)`。已有轮询数据应直接复用；组件不应另行发送 GATT 请求。BLE 序列号显示开关则从 `FFC1` 读取，不能根据设备名称猜测。

## GATT 调度

所有 GATT 读写必须进入同一个调度器。三个队列按以下优先级取出任务：

| 方法 | 优先级 | 适用操作 |
| --- | --- | --- |
| `enqueueWrite` | 高 | 用户写入、寄存器读改写、DFU 查询命令发送 |
| `enqueueRead` | 中 | 初始读取、用户显式读取 |
| `enqueuePoll` | 低 | 周期性状态读取 |

每次执行一个任务，任务完成后才选择下一项。高优先级任务不会中断正在执行的任务；一次批量轮询内部的多次读取也会先执行完毕。

`timedRead` 只负责读取和记录耗时，不负责排队。调用它的方法必须在外层使用相应队列。`detectCompatMode()` 是项目约定的例外：它在连接阶段、轮询启动前执行。

`destroy()` 清空等待队列并重置运行标志，不会取消已经交给底层蓝牙接口的操作。当前实现也不会主动拒绝被丢弃任务的 Promise，或阻止后续重新入队。

## 写入流程

典型路径为：

```text
组件事件 → useBle → BleManager.write* → WriteQueue.enqueue
        → GattScheduler.enqueueWrite → rawWrite → GATT 特征
```

风速、档位和定时等操作会先发送乐观快照，再写入设备；失败时，相应方法恢复先前值。部分写方法仅记录失败日志，因此不能把 Promise 完成当作设备已接受命令的统一凭证。应结合后续快照或显式回读确认结果。

### 重试与自然风互斥

`rawWrite` 优先使用 `writeValueWithoutResponse`，不支持时使用 `writeValue`。默认最多尝试 3 次，包含首次尝试；失败后的间隔为 200 ms。

调速前若自然风开启，写任务先关闭自然风，等待 100 ms，再写风速。切换到非零档位时也执行这一流程。风扇关闭时写入非零风速，会根据功能开关先设置为 1 档。

### 寄存器写入

位域更新需要在同一个写任务中读取当前值、修改目标位，再发送 ASCII 命令。保留其他位是调用方和实现都必须遵守的约束。

当前 `writeRegisterBit` 从回读数据的第 0 字节取值；而 `POWER_CONFIG` 各寄存器的解析偏移并不相同。维护这段代码时须对照协议偏移，不能仅凭“读改写”这一流程认定目标寄存器的其他位已被正确保留。

## 读取与轮询

初始读取包含定时、校准、自然风开关、降档模式、休眠延时、曲线点数和时长。128 字节曲线单独读取，失败后额外重试 2 次，间隔 500 ms。若存在 `FFC1`，还会尝试读取 BLE 序列号显示状态。

轮询读取风速、电池、电源、电机、自然风、降档模式、快充配置和定时；存在 Turbo 倒计时特征时，也会尝试读取该字段。

网页默认轮询间隔为 500 ms，可通过设置调整。SDK 在一轮处理结束后再等待指定间隔，因此实际快照周期还包含 GATT 操作耗时。SDK 本身需要调用方主动启动轮询。

轮询开始时保存 `lastWriteMs`。若期间发生用户写入，这轮数据不推送给界面，以减少旧数据覆盖乐观状态的情况。

网页的 [`usePolling`](../src/hooks/usePolling.ts) 在页面隐藏时停止轮询，在页面重新可见且仍连接时恢复。后台期间不会持续采集完整的电池学习数据。

## DFU 查询与升级

管理器使用 `FEE1` 发送版本和序列号查询，通过 `FEE2` 通知接收响应。`sendDfu` 的发送操作进入写队列，响应等待默认超时为 3,000 ms。超时计时从查询创建时开始，包含排队时间。

[`BlePackageProtocol`](../packages/sdk/src/dfu/packageProtocol.ts) 负责帧封装、解包和 CRC8 校验。序列号按小端序解析，与主控、电源服务的大端序字段不同。

固件升级由网页 [`dfuStateMachine`](../src/dfu/dfuStateMachine.ts) 和 SDK 的 DFU 模块协作完成。网页通过 `usePausePolling` 暂停和恢复普通轮询，以减少资源竞争。SDK 的 DFU 导出已标记为弃用；新接入方应注意后续版本的接口变更。

## 诊断指标

SDK 默认使用不记录数据的 `NoOpMetricsCollector`。需要诊断时，可在构造 `BleManager` 时注入 `BleMetricsCollector`：

- `recordOp` 记录读写类型、特征、字节数、耗时和错误。
- `recordSnapshot` 记录轮询结束时的队列统计。
- `setSchedulerState` 记录当前任务类别。

网页通过回调把指标写入 [`useBleMetrics`](../src/stores/bleMetrics.ts)，在 `/debug/ble` 展示。指标记录与 SDK 内的协议处理分离。

## 扩展功能时的检查项

1. 在 SDK 中定义协议和解析逻辑，在网页层添加界面及连接逻辑。
2. 根据用途选择 GATT 队列，避免绕过调度器读写。
3. 复用设备快照，并明确新增字段的单位、缺失值和固件条件。
4. 处理可选特征不存在、断连及写入失败的情况。
5. 分别验证虚拟设备行为和真实设备行为，记录验证范围。
