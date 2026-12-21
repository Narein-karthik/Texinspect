import { onAuthStateChanged } from 'firebase/auth';
import React, { useEffect } from 'react';
import { auth } from '../../services/firebase/client';
import { inspectionService } from '../../services/firebase/inspectionService';
import { storeReady, useStore } from '../../store';

import { AccountLookupError, AdminAccessDeniedError, resolveUser } from '../../services/firebase/accountService';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const setCurrentUser = useStore((state) => state.setCurrentUser);
  const setInspections = useStore((state) => state.setInspections);
  const currentUser = useStore((state) => state.currentUser);

  const [authReady, setAuthReady] = React.useState(false);
  const [records, setRecords] = React.useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let generation = 0;
    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      const currentGeneration = ++generation;
      await storeReady;
      if (currentGeneration !== generation) return;
      if (firebaseUser) {
        setAuthReady(false);
        resolveUser(firebaseUser)
          .then((user) => {
            if (currentGeneration !== generation) return;
            const previous = useStore.getState().currentUser;
            if (previous?.id !== user.id || previous.role !== user.role) {
              setInspections([]);
              setRecords('loading');
            }
            setCurrentUser(user);
            setAuthReady(true);
          })
          .catch((error) => {
            if (currentGeneration !== generation) return;
            setAuthReady(true);
            if (error instanceof AdminAccessDeniedError) {
              setCurrentUser(null);
              setInspections([]);
              return;
            }
            if (!(error instanceof AccountLookupError)) console.error('Unable to resolve user profile', error);
            setCurrentUser(null);
            setInspections([]);
          });
      } else {
        setAuthReady(true);
        setRecords('loading');
        setCurrentUser(null);
        setInspections([]);
      }
    });

    return () => {
      generation++;
      unsubscribeAuth();
    };
  }, [setCurrentUser, setInspections]);

  useEffect(() => {
    if (!authReady || !currentUser?.id) return;
    let active = true;
    const receive = (data: Parameters<typeof setInspections>[0]) => {
      if (!active) return;
      setInspections(data);
      setRecords('ready');
    };
    const failed = () => { if (active) setRecords('error'); };
    const unsubscribe = currentUser.role === 'ADMIN'
      ? inspectionService.subscribeToAllInspections(receive, failed)
      : inspectionService.subscribeToInspections(currentUser.id, receive, failed);

    return () => { active = false; unsubscribe(); };
  }, [authReady, currentUser?.id, currentUser?.role, setInspections]);

  if (!authReady || (currentUser && records === 'loading')) {
    return <p role="status" className="p-10 text-center font-semibold">Loading TexInspect…</p>;
  }

  return (
    <>
      {currentUser && records === 'error' && (
        <p role="alert" className="bg-amber-50 p-4 pt-20 text-center">Unable to load the latest reports. Check your connection and refresh when your work is saved.</p>
      )}
      {children}
    </>
  );
}
