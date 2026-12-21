import { useCallback, useLayoutEffect, useMemo, useReducer, type SetStateAction } from 'react';
import { useStore } from '../store';
import { openTabEntry, tabKey } from './tabStorage';

export function useTabState<T>(name: string, initial: T) {
  const user = useStore(state => state.currentUser);
  const key = tabKey(user, name);
  const entry = useMemo(() => openTabEntry(key, initial), [key]);
  const [, render] = useReducer(value => value + 1, 0);

  useLayoutEffect(() => {
    entry.activate();
  }, [entry]);

  const update = useCallback((action: SetStateAction<T>) => {
    // Write before navigation can unmount the form, including the last keystroke.
    entry.write(typeof action === 'function'
      ? (action as (previous: T) => T)(entry.value)
      : action);
    render();
  }, [entry]);

  return [entry.value, update, entry.memoryOnly && entry.value !== null] as const;
}
