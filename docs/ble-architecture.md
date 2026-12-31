# BLE 通信架构

网页和命令行各自创建一个 [DeviceSession](../packages/sdk/src/ble/session.ts)。
会话拥有当前连接的快照、轮询设置和订阅列表。一次连接只使用一个调度器。

## 模块职责

| 模块 | 职责 |
| --- | --- |
| [网页传输](../packages/sdk/src/ble/webTransport.ts) | 包装浏览器的设备、服务和特征，管理原生对象归属及事件监听 |
| [Node 传输](../packages/cli/src/core/nodeTransport.ts) | 检查本机适配器、扫描和选择设备，复用 Web Bluetooth 对象封装 |
| [BleManager](../packages/sdk/src/ble/manager.ts) | 处理一次连接的建立、取消、断开和轮询周期，提供公开读写方法 |
| [DeviceLink](../packages/sdk/src/ble/link.ts) | 持有本次连接的特征、队列、能力、读数和信息查询通道 |
| [字段](../packages/sdk/src/ble/fields.ts)与[解析器](../packages/sdk/src/ble/parsers.ts) | 统一初次读取、轮询和回读的字段含义 |
| [控制命令](../packages/sdk/src/ble/controls.ts) | 检查输入、处理模式互斥、组合读写步骤并核对结果 |
| [网页连接](../src/hooks/useBle.ts) | 把快照交给 Zustand，管理操作状态、界面提示和草稿归属 |
| [命令表](../packages/cli/src/core/commands.ts) | 共用终端命令、参数定义及 MCP 调用逻辑 |

## 连接与断开

1. 会话注册回调，进入 `connecting`。平台按 `FFF0` 服务筛选风扇，用户可以取消选择。
2. 管理器发现已授权服务和特征，按实际读写属性生成基础能力。读取风速成功后，继续查询电机格式、自然风和档位。
3. 状态变为 `connected`，会话开始轮询。定时、校准、固件版本、序列号和曲线等字段异步到达。
   版本相关操作按[能力表](../packages/sdk/src/ble/capabilities.ts)逐项开启。
4. 断开时，管理器终止轮询、解除监听、结束查询并销毁调度器。会话清空快照，发布 `idle` 或 `error`。
   每次连接核对管理器和回调身份。旧连接的迟到结果只能访问已关闭的对象。

网页将设备读数放入 [useDeviceStore](../src/stores/device.ts)，使用选择器订阅。
连接进度和忙碌状态由 [useConnectionStore](../src/stores/connection.ts) 管理。
命令行通过 `session.snapshot` 和 `session.sessionState` 取得同一套信息。业务组件只调用公开的控制方法。

## GATT 调度

[GattScheduler](../packages/sdk/src/ble/scheduler.ts) 同时执行一个任务。同一优先级按提交顺序执行。
当前任务完成后，依次检查以下队列。

| 队列 | 任务 |
| --- | --- |
| `enqueueWrite` | 用户写入、模式切换、必要的前置读取和回读、发送设备信息查询 |
| `enqueueRead` | 初始状态、配置、显式读取、失败后的状态核实 |
| `enqueuePoll` | 低优先级分组轮询 |

组合命令在同一写入任务中执行全部步骤。任务内部直接使用已排入队列的 `Command` 读写接口。
这样可避免一个写入任务等待同一队列中的另一个任务。原生调用完成前，后续任务需要等待。
调度器销毁后，进行中、等待中和新提交的任务都会收到拒绝原因。

[DeviceInfoChannel](../packages/sdk/src/ble/deviceInfo.ts) 在发送查询前订阅通知。
每次只等待一个响应类型。指令发出后释放调度器，通知按帧组装，默认等待 3 秒。
断开时移除监听，查询超时或收到设备拒绝时报告原因。

## 读数与写入确认

每轮按风扇、定时与 Turbo、电源与电池、电机分组。每隔至少 5 秒附加降档和电源配置。
组与组之间可以执行更高优先级的任务。停止或重新设置轮询时，已取消的一轮停止发布尚未完成的分组。
网页切到后台时还会结束[电池采样区间](battery-estimation.md)。

一组内某个字段读取失败时，该字段变为 `undefined`，其余成功字段仍可使用。
同一特征连续出现相同错误时只提示一次，成功读取后恢复提示。
只有同一组的电池和电源都读取成功才更新 `batterySampleAt`。

可回读命令会核对设备值，结果不符时保留实际读数并向调用方抛出错误。
写入后尚未确认的字段会失效，并单独排队重新读取。只写指令的界面提示为“已发送”。
自然风编辑器按设备保存草稿，提交过程中继续编辑的内容会保留。

## 诊断和验证

调度器在任务入队和状态变化时发布等待数量。网页记录最近 200 次操作的耗时、字节数和错误。
平均值和百分位数使用其中成功的记录，延迟分布和累计次数统计自上次重置以来的操作。

新增特征时同步检查 [协议参考](ble-protocol.md)、[JSON](w96p-gatt.json)、[XML](w96p-gatt.xml) 和 SDK 字段定义。
涉及硬件的验收记录应包含型号、固件版本、特征属性、实际长度、写入前后读数和断开重连结果。
