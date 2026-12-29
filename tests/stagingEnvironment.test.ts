import assert from 'node:assert/strict';
import test from 'node:test';
import {selectFirebaseConfig} from '../src/services/firebase/environment.mjs';
const env={VITE_STAGING_FIREBASE_API_KEY:'test-key',VITE_STAGING_FIREBASE_AUTH_DOMAIN:'example-stage.firebaseapp.com',VITE_STAGING_FIREBASE_PROJECT_ID:'example-stage',VITE_STAGING_FIREBASE_STORAGE_BUCKET:'example-stage.firebasestorage.app',VITE_STAGING_FIREBASE_MESSAGING_SENDER_ID:'123',VITE_STAGING_FIREBASE_APP_ID:'stage-app'};
test('staging never falls back to production configuration',()=>{
  assert.throws(()=>selectFirebaseConfig('staging',{}));
  assert.throws(()=>selectFirebaseConfig('staging',{...env,VITE_STAGING_FIREBASE_PROJECT_ID:'tex-proj'}));
  assert.throws(()=>selectFirebaseConfig('staging',{...env,VITE_STAGING_FIREBASE_STORAGE_BUCKET:'tex-proj.firebasestorage.app'}));
  assert.equal(selectFirebaseConfig('staging',env).projectId,'example-stage');
});

test('production reads the web config only and staging rejects any shared identity', () => {
  const prod = { apiKey:'prod-key', projectId:'prod-xyz', authDomain:'prod-xyz.firebaseapp.com',
    storageBucket:'prod-xyz.appspot.com', appId:'prod-app', messagingSenderId:'987' };
  const config = { VITE_FIREBASE_CONFIG: JSON.stringify({ ...prod, extra:'server-only' }) };
  assert.deepEqual(selectFirebaseConfig('production',config),prod);
  assert.throws(() => selectFirebaseConfig('production',env));
  assert.throws(() => selectFirebaseConfig('staging',config));
  assert.throws(() => selectFirebaseConfig('staging',{...env,...config,VITE_STAGING_FIREBASE_API_KEY:prod.apiKey}));
  assert.throws(() => selectFirebaseConfig('staging',{...env,VITE_STAGING_FIREBASE_PROJECT_ID:'tex-proj',
    VITE_STAGING_FIREBASE_AUTH_DOMAIN:'tex-proj.firebaseapp.com',VITE_STAGING_FIREBASE_STORAGE_BUCKET:'tex-proj.appspot.com'}));
  assert.equal(selectFirebaseConfig('staging',{...env,...config}).apiKey,'test-key');
});
