import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Box, Text, useApp, useInput, useWindowSize } from 'ink';
import TextInput from 'ink-text-input';
import type { DeviceSession } from '@gggxbbb/w96p-ble-sdk';
import { executeLine, type CommandContext } from '../core/commands.js';
import { formatStatusLines } from '../core/formatStatus.js';
import { cmdLogStore, diagLogStore } from './logStore.js';
import { pickerStore } from './pickerStore.js';

export function App({
  session,
  connectDevice,
}: {
  session: DeviceSession;
  connectDevice: (name?: string) => Promise<void>;
}) {
  const { exit } = useApp();
  const { rows, columns } = useWindowSize();

  const [input, setInput] = useState('');
  const [offset, setOffset] = useState(0);
  const subscribeSnapshot = useMemo(() => session.onSnapshot.bind(session), [session]);
  const subscribeState = useMemo(() => session.onState.bind(session), [session]);
  const snapshot = useSyncExternalStore(subscribeSnapshot, () => session.snapshot);
  const sstate = useSyncExternalStore(subscribeState, () => session.sessionState);
  const [selIdx, setSelIdx] = useState(0);
  const cmdLines = useSyncExternalStore(cmdLogStore.subscribe, cmdLogStore.getLines);
  const diagLines = useSyncExternalStore(diagLogStore.subscribe, diagLogStore.getLines);
  const candidates = useSyncExternalStore(pickerStore.subscribe, pickerStore.getCandidates);

  const scanning = sstate.state === 'connecting';
  const phase = scanning ? (candidates.length > 0 ? 'pick' : 'scan') : 'normal';

  // 仅一台候选时 2s 后自动选中
  const onlyDevice = phase === 'pick' && candidates.length === 1 ? candidates[0]!.id : undefined;
  useEffect(() => {
    if (onlyDevice === undefined) return;
    const t = setTimeout(() => {
      const current = pickerStore.getCandidates();
      if (current.length === 1 && current[0]?.id === onlyDevice) current[0].select();
    }, 2000);
    return () => clearTimeout(t);
  }, [onlyDevice]);

  // 候选设备发生变化时保持有效选择。
  useEffect(() => {
    setSelIdx((i) => Math.max(0, Math.min(i, candidates.length - 1)));
  }, [candidates.length]);

  const ctx = useMemo<CommandContext>(
    () => ({
      session,
      connectDevice,
      log: (line) => cmdLogStore.push(line),
      clearLog: () => {
        cmdLogStore.clear();
        diagLogStore.clear();
      },
      requestExit: () => exit(),
    }),
    [session, connectDevice, exit],
  );

  const statusLines = formatStatusLines(sstate, snapshot);
  const visibleCount = Math.min(candidates.length, Math.max(1, rows - statusLines.length - 10));
  const first = Math.max(0, selIdx - visibleCount + 1);
  const bottomRows = phase === 'pick' ? visibleCount + 3 : 1;
  const logRows = Math.max(1, rows - statusLines.length - bottomRows - 5);
  const limit = Math.max(0, Math.max(cmdLines.length, diagLines.length) - logRows);
  const distance = Math.min(offset, limit);
  const visibleLines = (lines: string[]) => {
    const end = Math.min(lines.length, Math.max(logRows, lines.length - distance));
    return lines.slice(Math.max(0, end - logRows), end);
  };

  useInput((ch, key) => {
    if (key.ctrl && ch === 'c') {
      exit();
      return;
    }
    if (scanning && key.escape) {
      session.disconnect();
      return;
    }
    if (phase === 'pick') {
      if (key.upArrow) setSelIdx((i) => Math.max(0, i - 1));
      else if (key.downArrow) setSelIdx((i) => Math.min(candidates.length - 1, i + 1));
      else if (key.return) candidates[selIdx]?.select();
      return;
    }
    if (key.pageUp || key.upArrow) setOffset(Math.min(limit, distance + (key.pageUp ? logRows : 1)));
    if (key.pageDown || key.downArrow) setOffset(Math.max(0, distance - (key.pageDown ? logRows : 1)));
  });

  const onSubmit = (value: string): void => {
    setInput('');
    setOffset(0);
    void executeLine(value, ctx);
  };

  return (
    <Box flexDirection="column" height={rows}>
      <Box
        borderStyle="round"
        borderColor={sstate.connected ? 'green' : 'gray'}
        flexDirection="column"
        paddingX={1}
      >
        {statusLines.map((line, i) => (
          <Text key={i} wrap="truncate">
            {line}
          </Text>
        ))}
      </Box>
      <Box flexGrow={1}>
        <Box
          borderStyle="round"
          borderColor="gray"
          flexDirection="column"
          flexGrow={2}
          flexBasis={0}
          overflow="hidden"
          paddingX={1}
        >
          <Text dimColor wrap="truncate">日志{limit > 0 && ' · PgUp / PgDn 翻页'}{distance > 0 && ' · 上方 ' + distance + ' 行'}</Text>
          <Box flexDirection="column" flexGrow={1} justifyContent="flex-end">
            {visibleLines(cmdLines).map((line, i) => (
              <Text key={i} wrap="truncate">
                {line}
              </Text>
            ))}
          </Box>
        </Box>
        {diagLines.length > 0 && <Box
          borderStyle="round"
          borderColor="gray"
          flexDirection="column"
          width={Math.max(20, Math.floor(columns / 3))}
          overflow="hidden"
          paddingX={1}
        >
          <Text dimColor>诊断</Text>
          <Box flexDirection="column" flexGrow={1} justifyContent="flex-end">
            {visibleLines(diagLines).map((line, i) => (
              <Text key={i} wrap="truncate" dimColor>
                {line}
              </Text>
            ))}
          </Box>
        </Box>}
      </Box>
      {phase === 'pick' ? (
        <Box flexDirection="column" borderStyle="round" borderColor="cyan" paddingX={1}>
          <Text color="cyan" wrap="truncate">选择设备（↑↓ 移动，回车连接，Esc 取消）</Text>
          {candidates.slice(first, first + visibleCount).map((c, i) => (
            <Text key={c.id} wrap="truncate" color={i + first === selIdx ? 'green' : undefined}>
              {i + first === selIdx ? '❯ ' : '  '}
              {c.name ?? '(无名)'}  {c.id}
            </Text>
          ))}
        </Box>
      ) : phase === 'scan' ? (
        <Box>
          <Text dimColor>正在查找附近的风扇，按 Esc 取消</Text>
        </Box>
      ) : (
        <Box>
          <Text color="cyan">w96p&gt; </Text>
          <TextInput value={input} onChange={setInput} onSubmit={onSubmit} />
        </Box>
      )}
    </Box>
  );
}
