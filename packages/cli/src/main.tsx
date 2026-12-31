import { parseArgs } from 'node:util';
import { render } from 'ink';
import { BleManager, DeviceSession, VirtualManager } from '@gggxbbb/w96p-ble-sdk';
import { NodeTransport } from './core/nodeTransport.js';
import { runMcpServer } from './mcp/server.js';
import { App } from './tui/App.js';
import { cmdLogStore, redirectConsole } from './tui/logStore.js';
import { pickerStore } from './tui/pickerStore.js';

const { values } = parseArgs({
  options: {
    virtual: { type: 'boolean', default: false },
    poll: { type: 'string', default: '500' },
    name: { type: 'string' },
    mcp: { type: 'boolean', default: false },
  },
});

const pollMs = Number(values.poll);
if (!Number.isInteger(pollMs) || pollMs < 100 || pollMs > 60_000) {
  console.error('--poll 必须是 100~60000 之间的毫秒数');
  process.exit(1);
}

const session = new DeviceSession(pollMs);

const connectDevice = async (name?: string): Promise<void> => {
  if (values.virtual) {
    await session.connect(new VirtualManager());
    return;
  }
  // --name / connect <name> 命中即自动选中；TUI 无过滤时进交互选择（候选实时进菜单）；
  // MCP 模式没有交互界面，首台匹配设备自动选中。
  const nameFilter = (name ?? values.name)?.toLowerCase();
  const transport = new NodeTransport(
    nameFilter
      ? (device) => (device.name ?? '').toLowerCase().includes(nameFilter)
      : values.mcp
        ? undefined
        : (device, select) => {
            pickerStore.add(device, select);
            return false;
          },
  );
  pickerStore.clear();
  try {
    await session.connect(new BleManager(transport));
  } finally {
    pickerStore.clear();
  }
};

if (values.mcp) {
  // stdout 是 MCP 协议通道：console.log/warn 降级到 stderr
  console.log = (...args: unknown[]) => console.error(...args);
  console.warn = (...args: unknown[]) => console.error(...args);
  session.onError((msg) => console.error(`[设备错误] ${msg}`));
  session.onState((s) =>
    console.error(`[状态] ${s.state}${s.deviceName ? `: ${s.deviceName}` : ''}`),
  );
  await runMcpServer({ session, connectDevice });
} else {
  const restoreConsole = redirectConsole();
  const connectFromTerminal = async (name?: string) => {
    try {
      await connectDevice(name);
    } catch (error) {
      if (session.sessionState.state !== 'idle') throw error;
      cmdLogStore.push(error instanceof Error ? error.message : String(error));
    }
  };
  const app = render(<App session={session} connectDevice={connectFromTerminal} />, {
    exitOnCtrlC: false,
    // 控制台消息由诊断面板展示。
    patchConsole: false,
    incrementalRendering: true,
  });

  session.onError(msg => {
    if (session.sessionState.connected) cmdLogStore.push('设备错误，' + msg);
  });
  let connected = false;
  session.onState((s) => {
    if (s.connected && !connected) cmdLogStore.push('已连接 ' + (s.deviceName ?? '蓝牙风扇'));
    if (connected && !s.connected) cmdLogStore.push('设备已断开，输入 connect 重新连接');
    connected = s.connected;
  });

  cmdLogStore.push(
    values.virtual
      ? '正在连接虚拟设备…'
      : `正在扫描设备${values.name ? `（--name: ${values.name}）` : ''}，稍候…`,
  );
  connectFromTerminal().catch((e: unknown) => {
    cmdLogStore.push(`连接失败，${e instanceof Error ? e.message : String(e)}`);
  });

  await app.waitUntilExit();
  session.disconnect();
  restoreConsole();
  process.exit(0);
}
