import { onAuthStateChanged } from 'firebase/auth';
import React, { useEffect } from 'react';
import { auth } from '../../services/firebase/client';
import { inspectionService } from '../../services/firebase/inspectionService';
import { useStore } from '../../store';

import { AccountLookupError, AdminAccessDeniedError, resolveUser } from '../../services/firebase/accountService';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const setCurrentUser = useStore((state) => state.setCurrentUser);
  const setInspections = useStore((state) => state.setInspections);
  const currentUser = useStore((state) => state.currentUser);

  useEffect(() => {
    let generation = 0;
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      const currentGeneration = ++generation;
      if (firebaseUser) {
        resolveUser(firebaseUser)
          .then((user) => {
            if (currentGeneration === generation) setCurrentUser(user);
          })
          .catch((error) => {
            if (currentGeneration !== generation) return;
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
    if (!currentUser?.id) return;

    const unsubscribeInspections = currentUser.role === 'ADMIN'
      ? inspectionService.subscribeToAllInspections((data) => {
        setInspections(data);
      })
      : inspectionService.subscribeToInspections(currentUser.id, (data) => {
        setInspections(data);
      });

    return () => unsubscribeInspections();
  }, [currentUser?.id, currentUser?.role, setInspections]);

  return <>{children}</>;
}
