import { cloudPhotos, storeNewPhotos } from './photoStorage';
import { fitReportPhotos } from '../../utils/reportPhotos';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where
} from 'firebase/firestore';

import { Inspection } from '../../types';
import { ReportConflict, sameRevision } from '../../features/reports/reportSave';
import { getCertificateRef } from '../../utils/certificate';
import { getDefaultFabricConstruction } from '../../utils/fabricConstruction';
import { auth, db } from './client';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),

    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,

      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || []
    },

    operationType,
    path
  };

  console.error('Firestore Error:', JSON.stringify(errInfo));

  throw new Error(JSON.stringify(errInfo));
}

const INSPECTIONS_COLLECTION = 'inspections';

export const inspectionService = {

  async saveInspection(inspection: Inspection, expected?: Inspection): Promise<Inspection> {

    const path = `${INSPECTIONS_COLLECTION}/${inspection.id}`;

    try {

      // Upload outside the transaction so transaction retries never duplicate files.
      const prepared = expected && cloudPhotos ? await storeNewPhotos(inspection, expected) : inspection;
      const bounded = await fitReportPhotos(prepared);
      const cleanedInspection = JSON.parse(
        JSON.stringify({
          ...bounded,
          certificateRef: getCertificateRef(inspection),
          fabricConstruction: getDefaultFabricConstruction(
            inspection.fabricType,
            inspection.fabricConstruction || {
              gsm: inspection.gsm,
              width: '',
              additionalData: '',
            }
          ),
          updatedAt: new Date().toISOString()
        })
      );

      const ref = doc(db, INSPECTIONS_COLLECTION, inspection.id);
      if (expected) {
        // Check and commit together. A rejected editor save cannot publish a
        // provisional version to the listener or overwrite a concurrent edit.
        await runTransaction(db, async transaction => {
          const latest = await transaction.get(ref);
          if (!latest.exists() || !sameRevision(latest.data() as Inspection, expected)) {
            throw new ReportConflict();
          }
          transaction.set(ref, cleanedInspection);
        });
      } else {
        await setDoc(ref, cleanedInspection);
      }

      return cleanedInspection;

    } catch (error) {

      if (expected) throw error;
      handleFirestoreError(
        error,
        OperationType.WRITE,
        path
      );
    }
  },

  async deleteInspection(id: string) {

    const path = `${INSPECTIONS_COLLECTION}/${id}`;

    try {
      await deleteDoc(doc(db, INSPECTIONS_COLLECTION, id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async getInspection(id: string) {

    const path = `${INSPECTIONS_COLLECTION}/${id}`;

    try {

      const docSnap = await getDoc(
        doc(db, INSPECTIONS_COLLECTION, id)
      );

      return docSnap.exists()
        ? (docSnap.data() as Inspection)
        : null;

    } catch (error) {

      handleFirestoreError(
        error,
        OperationType.GET,
        path
      );
    }
  },

  async getUserInspections(userId: string) {

    try {

      const q = query(
        collection(db, INSPECTIONS_COLLECTION),
        where("inspectorId", "==", userId)
      );

      const querySnapshot = await getDocs(q);

      return querySnapshot.docs.map(
        doc => doc.data() as Inspection
      );

    } catch (error) {

      handleFirestoreError(
        error,
        OperationType.LIST,
        INSPECTIONS_COLLECTION
      );
    }
  },

  subscribeToInspections(
    userId: string,
    callback: (inspections: Inspection[]) => void,
    onError?: () => void
  ) {

    const q = query(
      collection(db, INSPECTIONS_COLLECTION),
      where("inspectorId", "==", userId)
    );

    return onSnapshot(

      q,

      (snapshot) => {

        const inspections = snapshot.docs.map(
          doc => doc.data() as Inspection
        );

        callback(inspections);
      },

      (error) => {
        if (onError) return onError();
        handleFirestoreError(
          error,
          OperationType.LIST,
          INSPECTIONS_COLLECTION
        );
      }
    );
  },

  subscribeToAllInspections(
    callback: (inspections: Inspection[]) => void,
    onError?: () => void
  ) {

    return onSnapshot(

      collection(db, INSPECTIONS_COLLECTION),

      (snapshot) => {

        const inspections = snapshot.docs.map(
          doc => doc.data() as Inspection
        );

        callback(inspections);
      },

      (error) => {
        if (onError) return onError();
        handleFirestoreError(
          error,
          OperationType.LIST,
          INSPECTIONS_COLLECTION
        );
      }
    );
  }
};
