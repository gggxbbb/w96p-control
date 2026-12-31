# W96P 控制

[打开控制面板](https://w96p.gxb.pub) · [SDK](packages/sdk/README.md) · [命令行和 MCP](packages/cli/README.md)

这是面向 Witrn W96P 和 W66D 风扇的第三方工具。网页通过 Web Bluetooth 直接连接风扇。
浏览器在本机保存设置、自然风草稿和电池学习记录。

## 连接风扇

1. 打开风扇和本机蓝牙，用支持 Web Bluetooth 的浏览器访问 HTTPS 页面。
2. 点击“连接设备”，在系统选择窗口中选择风扇。连接成功后，首页显示当前风速和可用操作。
3. 在“设置”中管理连接。找不到设备时，检查浏览器蓝牙权限以及其他客户端是否占用风扇。

| 页面 | 入口 | 可执行的操作 |
| --- | --- | --- |
| 控制 | `/` | 开关风扇、切换档位、调速、定时、切换自然风 |
| 更多控制 | `/?view=more` | 校准四档风速，设置休眠、降档、Turbo、指示灯和蓝牙广播 |
| 实时监控 | `/?view=monitor` | 选择指标，切换数字或仪表，拖动卡片并调整尺寸 |
| 自然风 | `/nature-wind` | 手绘、输入或合成 128 点曲线，读取、写入和保存设备曲线 |
| 电源 | `/power` | 查看电池、电机和供电数据，管理容量、计数和 USB-C 端口 |
| 设置 | `/settings` | 选择主题、轮询间隔、编辑方式和演示设备，检查应用更新 |

电源页提供[电池学习记录](docs/battery-estimation.md)和电源寄存器入口。设置页提供蓝牙诊断和固件信息入口。
具体功能取决于设备特征和固件版本。电源寄存器只读，固件页面仅提供查询。

原有书签仍可用。`/easy` 打开控制首页，`/fan` 打开更多控制，`/dashboard` 和 `/history` 打开实时监控。

## 草稿、记录和离线使用

- 自然风草稿按设备分别保存。连接后可以主动载入离线草稿。写入会逐点核对，保存指令单独发送。
- 学习记录按设备序列号管理。更换浏览器或清除网站数据前，请先导出需要保留的记录。
- 生产网页显示“离线资源已就绪”后可以断网打开。控制风扇需要蓝牙连接。
  应用有更新时，请先处理全部草稿、等待设备操作完成并断开连接，再从设置页更新。

## 本地开发

使用 Git 工作区、Node.js 22.12 或更高版本及 pnpm 11.25.0。在仓库根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的本地 HTTPS 地址。网页使用 React、TypeScript、Vite 和 Zustand。
`src/app/routes.ts` 定义导航和地址。`src/stores` 管理应用数据，`src/battery` 处理电池学习。
网页和命令行共用 `packages/sdk` 的设备会话与协议实现。

## 验证改动

按改动范围选用下列命令。浏览器测试使用本机安装的 Chrome。

| 命令 | 验证内容 |
| --- | --- |
| `pnpm lint` | 网页、脚本、SDK 和 CLI 的静态检查 |
| `pnpm test` | Chrome 中的输入操作、存储、数据迁移和读数计算 |
| `pnpm build` | 网页类型检查、生产构建和离线资源 |
| `pnpm preview` | 在本机预览生产构建 |
| `pnpm test:web` | 使用现有 `dist` 检查路由、桌面与手机布局、编辑和离线重开 |
| `pnpm test:upgrade previous.local` | 从指定的上一次生产构建更新至当前 `dist`，检查草稿、设置和离线资源 |
| `pnpm --dir packages/sdk typecheck` 和 `pnpm --dir packages/sdk test` | 协议、调度和曲线算法 |
| `pnpm --dir packages/cli typecheck` 和 `pnpm --dir packages/cli test` | 命令、状态和 MCP 通信 |
| `pnpm check:sdk` 和 `pnpm check:cli` | 分别打包并独立安装，检查导入、类型和可执行入口 |

应用更新测试要求两份构建具有不同的构建时间，且都包含当前设置页和草稿操作。
如需留存页面截图，请运行 `pnpm test:web --screenshots`，图片保存在 `refactor.local/`。

GitHub Actions 根据改动选择检查。发布 SDK 或 CLI 时，在 `main` 上手动运行对应的发布工作流，
输入包声明中的版本号。SDK 主版本跟随兼容固件系列，`18.x.y` 对应固件 1.8。

## 开发资料

- [BLE 通信架构](docs/ble-architecture.md)和[协议参考](docs/ble-protocol.md)
- [开发约定](AGENTS.md)、[问题跟踪](docs/agents/issue-tracker.md)、[分诊标签](docs/agents/triage-labels.md)
- [领域文档约定](docs/agents/domain.md)

本项目与 Witrn 官方无关。修改设备参数前请核对型号和额定值。
作者不对设备损坏、数据丢失或其他损失承担责任。代码使用 [MIT 许可证](LICENSE)。
