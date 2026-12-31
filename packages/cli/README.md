# @gggxbbb/w96p-cli

在终端或 MCP 客户端中使用 W96P 和 W66D 风扇。需要 Node.js 22.12 或更高版本。
连接风扇需要开启蓝牙并授予系统权限。每个进程使用一个设备会话。

## 启动

```sh
npx -y @gggxbbb/w96p-cli
npx -y @gggxbbb/w96p-cli --name W96P --poll 1000
npx -y @gggxbbb/w96p-cli --mcp
```

在仓库中开发时，运行 `pnpm cli` 启动终端界面，运行 `pnpm cli --mcp` 启动标准输入输出服务。

| 参数 | 含义 |
| --- | --- |
| `--name W96P` | 选择名称包含指定文字的第一台风扇，忽略大小写 |
| `--poll 1000` | 每轮结束后的等待毫秒数，默认 500，允许 100 至 60000 |
| `--mcp` | 通过 MCP 接受命令，等待客户端主动连接设备 |
| `--virtual` | 连接演示设备。独立的扫描命令仍访问本机蓝牙 |

## 终端操作

启动终端界面时自动扫描。使用方向键选择风扇，按回车键连接，按 Esc 取消。
仅有一台候选设备时，等待 2 秒后自动选择。在命令输入界面按上下方向键查看日志，按 PgUp 或 PgDn 翻页。
Windows 将一次扫描分成多个最长 3 秒的时间段，保留候选设备和用户选择。
Linux 会先检查蓝牙控制器。扫描和连接共用适配器可用性检查。

| 命令 | 用途 |
| --- | --- |
| `scan [秒]` | 列出附近的风扇，默认 5 秒，允许 1 至 30 秒 |
| `connect [名称]`、`disconnect`、`rescan` | 连接、断开、断开后重新扫描并连接 |
| `status`、`help`、`clear` | 查看状态、查看命令、清空日志 |
| `exit`、`quit` | 断开设备并退出 |
| `speed <风速>`、`gear <档位>` | 风速为 0 至 100，档位为 1 至 4，档位 0 表示关机 |
| `timer <秒>` | 设置定时关机，0 取消，最大 65535 秒 |
| `delay <秒>` | 设置蓝牙休眠，0 表示永不休眠，非零值按 10 至 65535 秒处理 |
| `nature <开关>` | 切换自然风 |
| `geardown <开关>` | 开启后按键直接关机，关闭后逐级降档 |
| `calib <一档> <二档> <三档> <四档>` | 四个 0 至 100 的整数，后一档至少等于前一档 |
| `battcap <mAh> <V>` | 按标称容量和电压设置设备容量，写入后核对 mWh |
| `turbo <开关>`、`turbotime <秒>` | 开关 Turbo，持续时间上限由固件和特征长度决定，0 恢复默认 |
| `light <等级>` | 亮度为 0 至 4，0 关灯 |
| `blename <名称>` | 固件 1.3 和 1.4 支持修改蓝牙名称，最多 17 个 UTF-8 字节 |
| `blesn <开关>` | 固件 1.7 起可设置广播名称中的序列号显示 |
| `powswitch <开关名> <开关>` | 保留命令名，设备寄存器只读，调用会报告限制原因 |

终端开关参数接受 `on`、`off`、`1` 或 `0`。设备实际能力见连接后的状态。

## MCP 服务

客户端通过标准输入输出通信。服务把诊断日志写入标准错误。使用 npx 的客户端配置如下。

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

1. 调用 `fan_scan`，例如传入 `{"windowSec": 5}` 查看附近的设备。
2. 调用 `fan_connect`，例如传入 `{"name": "W96P"}`。省略名称时按启动参数选择，默认连接第一台匹配设备。
3. 调用 `fan_status` 查看 JSON 文本中的 `session` 和 `snapshot`。
   风速在连接就绪时可用，固件版本和扩展能力会继续更新。
4. 依照工具返回的参数定义调用控制命令。例如 `fan_speed` 接受 `{"pct": 35}`，`fan_nature` 接受 `{"on": true}`。
5. 调用 `fan_disconnect` 结束会话。断开后 `snapshot` 为空对象。

工具列表由命令注册表生成，终端专用的帮助、清屏和退出命令留在终端。
未知参数、类型错误、越界值和设备操作失败会返回 `isError: true`。
标准输入关闭时服务断开设备并退出。

## 开发检查

在仓库根目录运行以下命令。安装检查会使用生成的 `dist/cli.mjs` 启动 MCP 服务。

```sh
pnpm --dir packages/cli typecheck
pnpm --dir packages/cli test
pnpm check:cli
```

[协议参考](https://github.com/gggxbbb/w96p-control/blob/main/docs/ble-protocol.md) · [MIT 许可证](LICENSE)
