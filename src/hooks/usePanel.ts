import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

// A panel is one history step on the same page. Only its identifier goes in history.
export function usePanel() {
  const location = useLocation();
  const navigate = useNavigate();
  const panel: string | undefined = location.state?.panel;
  const currentKey = useRef<string | null>(null);

  useLayoutEffect(() => {
    currentKey.current = location.key;
    return () => { currentKey.current = null; };
  }, [location.key]);

  const openPanel = (name: string) => {
    if (panel === name) return;
    // A previously deleted item can leave an inactive panel in Forward history.
    navigate(location, { replace: !!panel, state: { ...location.state, panel: name } });
  };

  const closePanel = () => {
    // A save may complete after the user already pressed Back.
    if (panel && currentKey.current === location.key) {
      currentKey.current = null;
      navigate(-1);
    }
  };

  return { panel, openPanel, closePanel };
}
