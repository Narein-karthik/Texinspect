import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, deleteDoc, terminate, setLogLevel } from 'firebase/firestore';

const projectId = 'demo-texinspect';
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error('Local emulator required; refusing any live database.');
setLogLevel('silent');
const [hostname, port] = host.split(':');
const apps = [];
function client(uid) {
  const app = initializeApp({ projectId, apiKey: 'demo-key', appId: `demo:${uid || 'anon'}` }, uid || 'anon');
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, hostname, Number(port), uid ? { mockUserToken: { sub: uid, user_id: uid } } : {});
  return db;
}
function field(value) {
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(field) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k,v])=>[k,field(v)])) } };
}
async function seed(path, data) {
  const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k,v])=>[k,field(v)])) }) });
  assert.ok(response.ok, `Seed failed: ${response.status}`);
}
const denied = promise => assert.rejects(promise, error => error.code === 'permission-denied');
const record = (id, uid, factoryId) => ({ id, customerName: 'Test', orderNumber: 'PO', inspectorId: uid, inspectorName: uid, factoryId, inspectionDate: '2026-01-01', rolls: [], status: 'DRAFT', syncStatus: 'SYNCED', totalPoints: 0, pointsPer100Yds: 0, isPass: true });
try {
  for (const [uid,role,factoryId] of [['owner','INSPECTOR','f1'],['other','INSPECTOR','f2'],['admin','ADMIN','f1']]) await seed(`users/${uid}`, { id: uid, name: uid, role, factoryId, active: true });
  await seed('inspections/report1', record('report1','owner','f1'));
  await seed('inspections/report2', record('report2','other','f2'));
  const owner = client('owner'), other = client('other'), admin = client('admin'), anon = client(null);
  assert.ok((await getDoc(doc(owner,'inspections','report1'))).exists());
  await denied(getDoc(doc(other,'inspections','report1')));
  await denied(getDoc(doc(anon,'inspections','report1')));
  assert.ok((await getDoc(doc(admin,'inspections','report1'))).exists());
  await denied(getDoc(doc(admin,'inspections','report2')));
  assert.equal((await getDocs(query(collection(admin,'inspections'),where('factoryId','==','f1')))).size,1);
  await denied(getDocs(collection(admin,'inspections')));
  await denied(updateDoc(doc(owner,'users','owner'),{role:'ADMIN'}));
  await denied(updateDoc(doc(owner,'users','owner'),{factoryId:'f2'}));
  await denied(setDoc(doc(owner,'inspections','new'), record('new','owner','f2')));
  await denied(setDoc(doc(owner,'inspections','new'), {...record('new','owner','f1'), totalPoints:-1}));
  await setDoc(doc(owner,'inspections','new'), record('new','owner','f1'));
  await denied(deleteDoc(doc(owner,'inspections','new')));
  await denied(deleteDoc(doc(admin,'inspections','report2')));
  await deleteDoc(doc(admin,'inspections','new'));
  await denied(updateDoc(doc(owner,'users','owner'),{active:false}));
  await seed('users/manager', { id: 'manager', name: 'manager', role: 'MANAGER', factoryId: 'f1', active: true });
  const manager = client('manager');
  assert.ok((await getDoc(doc(manager,'inspections','report1'))).exists());
  await denied(getDoc(doc(manager,'inspections','report2')));
  await denied(setDoc(doc(manager,'inspections','managerReport'), record('managerReport','manager','f1')));
  await denied(deleteDoc(doc(manager,'inspections','report1')));
  await seed('users/owner', { id: 'owner', name: 'owner', role: 'INSPECTOR', factoryId: 'f1', active: false });
  await denied(getDoc(doc(owner,'inspections','report1')));
  await denied(updateDoc(doc(owner,'inspections','report1'),{customerName:'Blocked'}));
  await denied(setDoc(doc(client('unregistered'),'users','unregistered'), {id:'unregistered',name:'unregistered',role:'INSPECTOR',factoryId:'factory-1',active:true}));
  console.log('Firestore emulator permissions passed.');
} finally {
  await Promise.all(apps.map(async app => { await terminate(getFirestore(app)); await deleteApp(app); }));
}
