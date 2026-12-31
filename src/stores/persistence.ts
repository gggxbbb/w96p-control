import { create } from 'zustand';
import type { PersistOptions } from 'zustand/middleware';
import { errorText } from './toast';

type Area = '应用设置' | '监控布局' | '自然风草稿';
export const useSaveErrors = create<Partial<Record<Area, string>>>(() => ({}));
const failedReads = new Set<Area>();

export function hydrationResult<T>(area: Area) {
  return () => (_state?: T, error?: unknown) => {
    if (error) {
      failedReads.add(area);
      useSaveErrors.setState({ [area]: '读取失败，已暂停保存。' + errorText(error) });
    } else if (failedReads.delete(area)) {
      useSaveErrors.setState({ [area]: undefined });
    }
  };
}

export function rejectUnknownVersion(_saved: unknown, version: number): never {
  throw new Error('无法识别存储格式版本 ' + version);
}

/** 存储失败时保留当前页面的输入，阻止损坏的原记录被覆盖。 */
export function watchPersistence<T, S>(area: Area, api: {
  getOptions(): Partial<PersistOptions<T, S>>;
  setOptions(options: Partial<PersistOptions<T, S>>): void;
}) {
  const storage = api?.getOptions().storage;
  if (!storage) {
    useSaveErrors.setState({ [area]: '无法访问本机存储，请检查浏览器权限。' });
    return;
  }
  api.setOptions({ storage: {
    ...storage,
    setItem: (key, value) => {
      if (failedReads.has(area)) return;
      try {
        storage.setItem(key, value);
        if (useSaveErrors.getState()[area]) useSaveErrors.setState({ [area]: undefined });
      } catch (error) {
        useSaveErrors.setState({ [area]: '保存失败，请保持页面打开。' + errorText(error) });
      }
    },
  } });
}
