import { useLayoutEffect } from 'react';
import type { NavigationType } from 'react-router-dom';

const positions = new Map<string, number>();

export function usePageScroll(userId: string | undefined, path: string, action: NavigationType) {
  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useLayoutEffect(() => {
    const key = JSON.stringify([userId, path]);
    window.scrollTo(0, action === 'POP' ? positions.get(key) ?? 0 : 0);
    // By unmount the next page can already have changed the height and clamped
    // scrollTop. Remember the position while this page is still visible.
    const remember = () => {
      positions.set(key, Math.max(0, window.scrollY));
      if (positions.size > 60) positions.delete(positions.keys().next().value);
    };
    remember();
    window.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('click', remember, true);
    return () => {
      window.removeEventListener('scroll', remember);
      window.removeEventListener('click', remember, true);
    };
    // Only route changes should move the page. Dialogs and form steps share the path.
  }, [path, userId]);
}
