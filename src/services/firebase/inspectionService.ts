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
import { ReportConflict, sameRevision, type ReportRevision } from '../../features/reports/reportSave';
import { getCertificateRef } from '../../utils/certificate';
import { getDefaultFabricConstruction } from '../../utils/fabricConstruction';
import { db } from './client';
import { reportError } from '../../utils/errorMonitoring';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType): never {
  reportError('firestore.' + operationType, error);
  throw error;
}

const INSPECTIONS_COLLECTION = 'inspections';

export const inspectionService = {

  async saveInspection(inspection: Inspection, expected?: Inspection | ReportRevision): Promise<Inspection> {

    try {

      // Upload outside the transaction so transaction retries never duplicate files.
      const prepared = cloudPhotos ? await storeNewPhotos(inspection, expected && "rolls" in expected ? expected : undefined) : inspection;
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
      handleFirestoreError(error, OperationType.WRITE);
    }
  },

  async deleteInspection(id: string) {

    try {
      await deleteDoc(doc(db, INSPECTIONS_COLLECTION, id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE);
    }
  },

  async getInspection(id: string) {

    try {

      const docSnap = await getDoc(
        doc(db, INSPECTIONS_COLLECTION, id)
      );

      return docSnap.exists()
        ? (docSnap.data() as Inspection)
        : null;

    } catch (error) {

      handleFirestoreError(error, OperationType.GET);
    }
  },

  async getUserInspections(userId: string, factoryId: string) {

    try {

      const q = query(
        collection(db, INSPECTIONS_COLLECTION),
        where("inspectorId", "==", userId), where("factoryId", "==", factoryId)
      );

      const querySnapshot = await getDocs(q);

      return querySnapshot.docs.map(
        doc => doc.data() as Inspection
      );

    } catch (error) {

      handleFirestoreError(error, OperationType.LIST);
    }
  },

  subscribeToInspections(
    userId: string,
    factoryId: string,
    callback: (inspections: Inspection[]) => void,
    onError?: () => void
  ) {

    const q = query(
      collection(db, INSPECTIONS_COLLECTION),
      where("inspectorId", "==", userId), where("factoryId", "==", factoryId)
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
        reportError('firestore.subscription', error);
        onError?.();
      }
    );
  },

  subscribeToAllInspections(
    factoryId: string,
    callback: (inspections: Inspection[]) => void,
    onError?: () => void
  ) {

    return onSnapshot(

      query(collection(db, INSPECTIONS_COLLECTION), where('factoryId', '==', factoryId)),

      (snapshot) => {

        const inspections = snapshot.docs.map(
          doc => doc.data() as Inspection
        );

        callback(inspections);
      },

      (error) => {
        reportError('firestore.subscription', error);
        onError?.();
      }
    );
  }
};
