# w96p-control Agent Rules

## ⚠️ 提交与推送

- **绝对禁止**在用户未明确指令的情况下执行 `git commit` 或 `git push`
- 改动完成后只能汇报改了什么，等待用户说"提交""推送""commit""push"等关键词

## SDK 版本号

- SDK 主版本号跟随兼容固件版本号。固件 `1.8` 系列对应 SDK `18.x.y`，固件 `1.7` 系列对应 SDK `17.x.y`。
- 兼容固件系列不变时，接口和功能调整只更新次版本号或修订号。
- 修改 `packages/sdk/` 下的代码后，必须主动询问用户是否调整 `packages/sdk/package.json` 中的版本号。
  用户已指定版本时，按指定版本执行。

## BLE GATT 操作必须通过调度器

每次连接共用一个 `GattScheduler`。所有 GATT 读写都必须通过对应队列执行，包括连接时的初始读取。

| 队列 | 优先级 | 调用示例 |
| --- | --- | --- |
| `enqueueWrite` | 高 | `DeviceLink.command()` 执行控制命令，`DeviceInfoChannel.request()` 发送查询 |
| `enqueueRead` | 中 | `readTimer()` 和 `readBleSn()` 通过 `DeviceLink.read()` 读取设备状态 |
| `enqueuePoll` | 低 | `DeviceLink.poll()` 通过 `sample()` 分组读取设备状态 |

组合命令在同一个写入任务中通过 `Command` 完成前置读取、写入和回读。
禁止在任务内等待同一调度器中的另一个任务。详见 [BLE 通信架构](docs/ble-architecture.md)。

## 状态管理

- 设备状态全部走 `useDeviceStore`（Zustand）
- **不要手写 `localStorage`**——Zustand 就是状态管理
- 组件读取设备状态用 `useDeviceStore((s) => s.xxx)`，不要自己发 GATT 请求（全局轮询已经读过了）

## 状态推断 vs 直接读取

- 能从已有 store 字段推断的状态就不要重复读 GATT
- 能从设备特征直接读回来的就不要猜（如 BLE_SN 读 FFC1，不是查设备名）

## 目录结构

- `packages/sdk/` 负责设备会话、BLE 协议和 GATT 调度，保持独立于 React。
- `packages/cli/` 提供命令行、终端界面和 MCP 服务，复用 SDK 的设备会话。
- `src/` 负责网页界面和应用逻辑。`stores/` 管理状态，`hooks/` 连接 SDK 与界面，`components/` 存放组件。
- BLE 协议细节统一放在 SDK 中。

## Agent skills

### Issue tracker

GitHub Issues in `gggxbbb/w96p-control` using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `CONTEXT.md` and `docs/adr/`. See `docs/agents/domain.md`.
