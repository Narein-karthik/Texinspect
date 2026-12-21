import { useLayoutEffect } from 'react';
import type { NavigationType } from 'react-router-dom';

const positions = new Map<string, number>();

export function usePageScroll(userId: string | undefined, path: string, action: NavigationType) {
  useLayoutEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    const key = JSON.stringify([userId, path]);
    root.scrollTop = action === 'POP' ? positions.get(key) ?? 0 : 0;
    // By unmount the next page can already have changed the height and clamped
    // scrollTop. Remember the position while this page is still visible.
    const remember = () => {
      positions.set(key, root.scrollTop);
      if (positions.size > 60) positions.delete(positions.keys().next().value);
    };
    remember();
    root.addEventListener('scroll', remember, { passive: true });
    root.addEventListener('click', remember, true);
    return () => {
      root.removeEventListener('scroll', remember);
      root.removeEventListener('click', remember, true);
    };
    // Only route changes should move the page. Dialogs and form steps share the path.
  }, [path, userId]);
}
