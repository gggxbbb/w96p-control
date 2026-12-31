import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { expect, it } from 'vitest';
import metadata from '../../package.json' with { type: 'json' };

it('标准输入输出服务使用包版本，报告连接状态并拒绝无效命令', async () => {
  const client = new Client({ name: 'w96p-check', version: metadata.version });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: process.env.W96P_CLI_BIN
      ? [process.env.W96P_CLI_BIN, '--mcp']
      : ['--import', 'tsx', 'src/main.tsx', '--mcp'],
    env: { TSX_DISABLE_CACHE: '1' },
  });
  try {
    await client.connect(transport);
    expect(client.getServerVersion()?.version).toBe(metadata.version);
    expect((await client.listTools()).tools).toHaveLength(19);
    const status = await client.callTool({ name: 'fan_status', arguments: {} });
    expect(status.content).toMatchObject([{ type: 'text', text: expect.stringContaining('"snapshot": {}') }]);
    for (const [name, args, error] of [
      ['fan_speed', { pct: 40 }, '未连接'],
      ['fan_turbo', { on: 'false' }, '布尔值'],
      ['fan_powswitch', { key: 'pd', on: true }, '仅支持读取'],
    ] as const) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError).toBe(true);
      expect(result.content).toMatchObject([{ text: expect.stringContaining(error) }]);
    }
  } finally {
    await client.close();
  }
}, 15000);
