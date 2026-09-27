# W96P 控制

<p align="center">
  <img src="public/icon-192.png" alt="W96P 控制图标" width="96" />
</p>

W96P 控制是面向 Witrn W96P、W66D 蓝牙风扇的第三方控制工具。网页通过低功耗蓝牙（BLE）直接连接设备，无需后端服务。仓库同时提供协议 SDK 和命令行工具。

## 连接设备

1. 开启风扇和电脑或手机的蓝牙。
2. 使用支持 Web Bluetooth 的浏览器打开 [W96P 控制面板](https://w96p.gxb.pub)。页面会检查浏览器兼容性。
3. 点击“连接设备”，在浏览器的设备选择窗口中选择风扇。
4. 连接后等待状态数据更新，再调节风速或修改设置。

网页需要浏览器提供 `navigator.bluetooth`，并允许访问蓝牙设备。无法连接时，先检查浏览器提示、蓝牙权限，以及设备是否仍被其他客户端占用。

本项目与 Witrn 官方无关。修改快充配置或升级固件前，请确认参数和固件适用于当前设备。相关操作可能影响设备运行，作者不对设备损坏、数据丢失或其他损失承担责任。

## 主要功能

| 功能 | 说明 |
| --- | --- |
| 风速与档位 | 调节 0%～100% 的风速，切换 1～4 档并设置档位校准值 |
| 自然风 | 编辑和写入 128 点曲线，使用预设或波形合成器生成曲线 |
| 定时关机 | 设置倒计时，或取消已有定时 |
| 状态监控 | 查看电池、电源和电机数据；可用字段取决于设备模式 |
| 电源配置 | 设置 C 口输入、输出及快充协议 |
| 固件相关功能 | 按固件能力提供 Turbo、灯光和蓝牙广播配置 |
| 电池学习 | 根据采样数据估算电量和容量，支持学习数据导入、导出 |
| 调试与升级 | 查看 BLE 指标，使用网页端的固件升级入口 |
| PWA | 提供可安装的渐进式 Web 应用及静态资源缓存 |

默认首页为简洁控制页 `/easy`，专业面板位于 `/dashboard`。PWA 缓存不替代蓝牙连接；控制设备仍需浏览器权限和可用的蓝牙接口。

W96P 使用完整电机数据，W66D 使用兼容模式。SDK 根据电机特征 `FFD3` 的返回长度识别模式，读取失败时回退到兼容模式。详见 [BLE 协议参考](docs/ble-protocol.md)。

## 本地开发

项目使用 pnpm 工作区。按当前锁文件，Vite 要求 Node.js `^20.19.0 || >=22.12.0`，CLI 的 Ink 依赖要求 Node.js `>=22`。同时开发网页和 CLI 时，使用 Node.js 22.12.0 或更高版本，并准备 pnpm，然后在仓库根目录执行：

```bash
pnpm install
pnpm dev
```

打开终端输出的开发地址。Vite 配置启用了本地 HTTPS，浏览器可能提示开发证书不受信任。

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 启动网页开发服务器 |
| `pnpm build` | 执行 TypeScript 检查并构建网页 |
| `pnpm preview` | 预览网页构建产物 |
| `pnpm lint` | 使用 oxlint 检查代码 |
| `pnpm exec vitest run src` | 运行 `src` 下的测试 |
| `pnpm cli --virtual` | 使用虚拟设备启动命令行界面 |
| `pnpm --filter @gggxbbb/w96p-cli test` | 运行 CLI 测试 |

SDK 当前直接导出 TypeScript 源码，根项目通过 Vite 别名引用本地 SDK。SDK 的 `test` 脚本是未配置测试的占位命令，不能作为验证入口。

## 项目结构

```text
packages/sdk/       BLE 协议、传输抽象、虚拟设备和曲线算法
packages/cli/       Node.js 命令行界面与 MCP 服务
src/components/    React 组件
src/pages/         网页页面
src/hooks/         React 与 SDK 的连接逻辑
src/stores/        Zustand 状态管理
src/dfu/           网页端固件升级状态机
docs/             协议、架构、算法和开发约定
```

网页使用 React 19、TypeScript、Vite 8、Tailwind CSS 4 和 Zustand；图表与布局分别使用 Recharts 和 react-grid-layout。SDK 不依赖 React 或 Zustand。

开发 BLE 功能时，所有 GATT 读写必须通过调度器串行执行。组件从 `useDeviceStore` 读取设备状态，通过 `useBle` 发起操作。具体规则见 [AGENTS.md](AGENTS.md) 和 [BLE 通信架构](docs/ble-architecture.md)。

## 文档导航

- [SDK 安装与接入](packages/sdk/README.md)
- [CLI 与 MCP 使用说明](packages/cli/README.md)
- [BLE 通信架构](docs/ble-architecture.md)
- [BLE 协议参考](docs/ble-protocol.md)
- [电池电量估算](docs/battery-estimation.md)
- [Issue 跟踪约定](docs/agents/issue-tracker.md)、[分诊标签](docs/agents/triage-labels.md)、[领域文档约定](docs/agents/domain.md)
- [前端重构设计记录](docs/superpowers/specs/2026-07-09-frontend-refactor-design.md)：历史方案，当前页面以代码为准

## 许可证

本项目使用 [MIT 许可证](LICENSE)。
