# @gggxbbb/w96p-cli

W96P、W66D 风扇的 Node.js 调试工具，提供终端交互界面（TUI）和模型上下文协议（MCP）服务两种运行模式。工具使用本项目的 BLE SDK，通过 `webbluetooth` 访问蓝牙设备。

## 安装与启动

CLI 的包声明为 Node.js `>=20`，但当前锁定的 Ink 7.1.1 要求 Node.js `>=22`。运行当前代码应使用 Node.js 22 或更高版本；同时开发根目录网页时，应满足 Vite 的要求，使用 Node.js 22.12.0 或更高版本。

连接真实设备还需要可用的蓝牙适配器、系统权限及兼容的原生依赖。项目原有记录未确认 macOS、Linux 的实际运行结果，不能仅凭依赖提供预编译包判断平台可用。

直接运行已发布的包：

```bash
npx -y @gggxbbb/w96p-cli
npx -y @gggxbbb/w96p-cli --mcp
npx -y @gggxbbb/w96p-cli --virtual
```

三条命令分别启动 TUI、MCP 服务和虚拟设备 TUI。也可以全局安装后使用 `w96p-cli`：

```bash
npm install -g @gggxbbb/w96p-cli
w96p-cli --virtual
```

## 启动参数

| 参数 | 说明 |
| --- | --- |
| `--virtual` | 使用虚拟设备，无需真实风扇 |
| `--mcp` | 启动使用标准输入、输出通信的 MCP 服务 |
| `--name W96P` | 按设备名称子串匹配，不区分大小写 |
| `--poll 1000` | 设置轮询间隔，单位为 ms；默认 500，范围为 100～60,000 |

TUI 在没有名称筛选条件时展示设备选择菜单。指定 `--name` 后自动选择匹配设备。MCP 没有交互菜单，未指定名称时自动选择首台匹配设备。

轮询间隔是两轮操作之间的等待时间，实际数据刷新周期还包含 BLE 读写耗时。

## TUI 操作

界面包含状态、命令日志和 SDK 诊断面板。输入 `help` 查看当前命令。

| 命令 | 说明 |
| --- | --- |
| `speed <0-100>` | 设置风速百分比 |
| `gear <0-4>` | 设置档位，0 表示关闭 |
| `timer <秒>` | 设置定时，0 表示取消；CLI 接受 0～65,535 |
| `delay <秒>` | 设置蓝牙休眠延时；CLI 接受 0～65,535 |
| `nature <on\|off>` | 开关自然风 |
| `geardown <on\|off>` | 设置降档模式 |
| `calib <1档> <2档> <3档> <4档>` | 设置各档风速，每项为 0～100 |
| `battcap <mAh> <标称电压V>` | 设置电池标称容量 |
| `powswitch <开关名> <on\|off>` | 设置电源寄存器开关 |
| `turbo <on\|off>` | 开关 Turbo |
| `turbotime <1-199秒>` | 设置 Turbo 时间，当前 CLI 限制为 1～199 秒 |
| `light <0-4>` | 设置灯光亮度 |
| `blename <名称>` | 修改蓝牙名称，需要固件支持 |
| `blesn <on\|off>` | 设置广播名称中的序列号显示 |
| `scan [秒]` | 扫描设备，扫描窗口为 1～30 秒 |
| `connect [名称]` | 连接设备，可按名称筛选 |
| `disconnect` / `rescan` | 断开连接 / 重新扫描连接 |
| `status` / `clear` / `exit` | 查看快照 / 清屏 / 退出 |

CLI 的输入范围不等于所有固件的有效范围。Turbo、灯光、名称修改和 `BLE_SN` 的支持条件不同，详见 [协议参考](../../docs/ble-protocol.md)。

## MCP 服务

使用 `--mcp` 时，标准输出仅传输 MCP 消息，日志写入标准错误。客户端配置示例：

```json
{
  "mcpServers": {
    "w96p": {
      "command": "npx",
      "args": ["-y", "@gggxbbb/w96p-cli", "--mcp"]
    }
  }
}
```

服务从命令注册表生成 `fan_` 前缀工具，参数以客户端获取的工具定义为准。`help`、`clear`、`exit`、`quit` 仅用于 TUI，不作为 MCP 工具暴露。

典型调用顺序如下。这是工具调用示意，不是终端命令：

```text
fan_scan({"windowSec": 5})
fan_connect({"name": "W96P"})
fan_status({})
fan_speed({"pct": 30})
fan_disconnect({})
```

MCP 启动后由客户端显式连接设备。未连接时调用需要设备的工具会返回错误。状态快照按增量更新，固件版本等延迟查询字段可能晚于基础数据到达。

## 连接限制

- 每个进程管理一台设备。使用同一风扇前，先断开其他网页或 CLI 客户端。
- 首次扫描可能需要数秒。查看诊断日志，区分扫描等待、权限错误和连接失败。
- CLI 不提供 DFU 或 OTA 固件升级，请使用网页端的升级入口。
- 虚拟设备适合验证命令流程，不能证明真实蓝牙链路可用。

## 从源码开发

在仓库根目录安装依赖后执行：

```bash
pnpm cli --virtual
pnpm --filter @gggxbbb/w96p-cli typecheck
pnpm --filter @gggxbbb/w96p-cli test
pnpm --filter @gggxbbb/w96p-cli build
```

源码入口为 [main.tsx](src/main.tsx)，命令定义在 [commands.ts](src/core/commands.ts)，MCP 工具映射在 [tools.ts](src/mcp/tools.ts)。构建产物为 `dist/cli.mjs`。

本包使用 [MIT 许可证](../../LICENSE)。
