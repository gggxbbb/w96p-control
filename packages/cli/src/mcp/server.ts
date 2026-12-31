/**
 * MCP server 模式
 *
 * stdio 传输：stdout 仅供协议，一切日志走 stderr（调用方需先重定向 console）。
 * 连接生命周期显式化：fan_connect / fan_disconnect 由 agent 控制；
 * 设备工具未连接时返回结构化错误（isError: true）。
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { DeviceSession } from '@gggxbbb/w96p-ble-sdk';
import metadata from '../../package.json' with { type: 'json' };
import type { CommandContext } from '../core/commands.js';
import { commandForToolName, toolArgsToTokens, toolListFromRegistry } from './tools.js';

export interface McpServerOptions {
  session: DeviceSession;
  connectDevice: (name?: string) => Promise<void>;
}

const errorResult = (message: string) => ({
  content: [{ type: 'text' as const, text: message }],
  isError: true,
});

export async function runMcpServer(opts: McpServerOptions): Promise<void> {
  const { session, connectDevice } = opts;
  const server = new Server(
    { name: 'w96p-cli', version: metadata.version },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: toolListFromRegistry(),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const { name, arguments: input } = req.params;
    try {
      const cmd = commandForToolName(name);
      if (!cmd) return errorResult(`未知工具: ${name}`);
      const tokens = toolArgsToTokens(cmd, input ?? {});
      if (name === 'fan_status') {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                { session: session.sessionState, snapshot: session.snapshot },
                null,
                2,
              ),
            },
          ],
        };
      }

      const lines: string[] = [];
      const ctx: CommandContext = {
        session,
        connectDevice,
        log: (line) => lines.push(line),
        clearLog: () => undefined,
        requestExit: () => undefined,
      };
      await cmd.execute(tokens, ctx);

      if ((name === 'fan_connect' || name === 'fan_rescan') && session.sessionState.connected) {
        const status = session.snapshot.fanSpeed === undefined ? '等待读数' : '快照已就绪';
        lines.push(`已连接 ${session.sessionState.deviceName ?? '未知设备'}（${status}）`);
      }

      return { content: [{ type: 'text' as const, text: lines.join('\n') || 'OK' }] };
    } catch (e) {
      return errorResult(e instanceof Error ? e.message : String(e));
    }
  });

  await server.connect(new StdioServerTransport());

  // SDK 的 StdioServerTransport 不监听 stdin 'end'，自行处理客户端断开：
  // 未连接时进程会随事件循环清空自然退出；已连接时必须显式断开并退出
  process.stdin.once('end', () => {
    opts.session.disconnect();
    process.exit(0);
  });
}
