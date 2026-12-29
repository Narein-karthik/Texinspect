import { onAuthStateChanged } from 'firebase/auth';
import React, { useEffect } from 'react';
import { auth } from '../../services/firebase/client';
import { inspectionService } from '../../services/firebase/inspectionService';
import { useStore } from '../../store';
import { reportError } from '../../utils/errorMonitoring';
import { resolveUser } from '../../services/firebase/accountService';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const currentUser = useStore(s => s.currentUser);
  const cacheError = useStore(s => !s.currentUser && s.syncError);
  const authReady = useStore(s => s.authReady);
  const [resolving, setResolving] = React.useState(true);
  const [records, setRecords] = React.useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let generation = 0;
    const unsubscribe = onAuthStateChanged(auth, async firebaseUser => {
      const token = ++generation;
      setResolving(true);
      setRecords('loading');
      try {
        await useStore.getState().beginSession(null);
        if (!firebaseUser || token !== generation || auth.currentUser?.uid !== firebaseUser.uid) return;
        const user = await resolveUser(firebaseUser);
        if (token === generation && auth.currentUser?.uid === user.id) await useStore.getState().beginSession(user);
      } catch (error) {
        if (token === generation) reportError('auth.resolve', error);
      } finally {
        if (token === generation) setResolving(false);
      }
    });
    return () => { generation++; unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!currentUser?.id || !authReady) return;
    let live = true;
    const onData = (data: import('../../types').Inspection[]) => {
      if (!live || auth.currentUser?.uid !== currentUser.id) return;
      useStore.getState().setInspections(data);
      setRecords('ready');
    };
    const onError = () => { if (live) setRecords('error'); };
    const unsubscribe = ['ADMIN','MANAGER'].includes(currentUser.role)
      ? inspectionService.subscribeToAllInspections(currentUser.factoryId, onData, onError)
      : inspectionService.subscribeToInspections(currentUser.id, currentUser.factoryId, onData, onError);
    const sync = () => { if (live) void useStore.getState().syncPending(); };
    window.addEventListener('online', sync); sync();
    return () => { live = false; unsubscribe(); window.removeEventListener('online', sync); };
  }, [currentUser?.id, currentUser?.role, currentUser?.factoryId, authReady]);
  if (resolving || !authReady || (currentUser && records === 'loading')) {
    return <p role="status" className="p-10 text-center font-semibold">Loading TexInspect...</p>;
  }
  if (cacheError) return <p role="alert" className="p-10 text-center">{cacheError}</p>;
  return <>
    {currentUser && records === 'error' && (
      <p role="alert" className="bg-amber-50 p-4 pt-20 text-center">
        Unable to load the latest reports. Check your connection and retry after saving your work.
      </p>
    )}
    {children}
  </>;
}
