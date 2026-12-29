import { selectFirebaseConfig } from '../src/services/firebase/environment.mjs';
// Integration test: only runs against a distinct, explicitly confirmed staging project.
// Creates disposable synthetic accounts, reports, and evidence; never touches real reports.
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { initializeApp as initAdmin, applicationDefault, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { getStorage as adminStorage } from 'firebase-admin/storage';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, doc, getDoc, getDocs, query, collection, where, setDoc, updateDoc, deleteDoc, terminate } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getBytes } from 'firebase/storage';

const { values }=parseArgs({options:{'confirm-project':{type:'string'}},strict:true});
const config = selectFirebaseConfig('staging', process.env);
if (values['confirm-project'] !== config.projectId) throw new Error('Explicit staging project confirmation required.');
if (!config.storageBucket) throw new Error('Live evidence checks require a configured staging Storage bucket.');
if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw new Error('Remove emulator environment overrides for the staging integration test.');
const adminApp=initAdmin({credential:applicationDefault(),projectId:config.projectId,storageBucket:config.storageBucket});
const db=adminFirestore(adminApp), authAdmin=adminAuth(adminApp), bucket=adminStorage(adminApp).bucket();
const run=`qa-${randomUUID()}`;
const factoryA=`${run}-a`, factoryB=`${run}-b`;
const clients=[], users=[], docs=[], objects=[];
let passed=0;
const check=async (name,fn)=>{await fn();passed++;console.log(`PASS ${name}`);};
const denied=promise=>assert.rejects(promise,error=>['permission-denied','storage/unauthorized','storage/unauthenticated'].includes(error.code));
function client(name){const app=initializeApp(config,`${run}-${name}`);const value={app,db:getFirestore(app),auth:getAuth(app),storage:getStorage(app)};clients.push(value);return value;}
async function member(name,role,factoryId){
  const uid=`${run}-${name}`, email=`${uid}@example.test`,password=randomUUID()+randomUUID();
  await authAdmin.createUser({uid,email,password});users.push(uid);
  const profile={id:uid,name,role,factoryId,active:true};const profileRef=db.collection('users').doc(uid);await profileRef.create(profile);docs.push(profileRef);
  const c=client(name);await signInWithEmailAndPassword(c.auth,email,password);return {...c,uid,name,factoryId};
}
function report(uid,name,factoryId,id){return {id,customerName:'Synthetic QA',orderNumber:'QA',inspectorId:uid,inspectorName:name,factoryId,inspectionDate:'2026-01-01',rolls:[],status:'DRAFT',syncStatus:'SYNCED',totalPoints:0,pointsPer100Yds:0,isPass:true};}
try {
  const owner=await member('owner','INSPECTOR',factoryA), peer=await member('peer','INSPECTOR',factoryA), other=await member('other','INSPECTOR',factoryB), sameAdmin=await member('admin-a','ADMIN',factoryA), foreignAdmin=await member('admin-b','ADMIN',factoryB), anon=client('anon');
  const id=`${run}-report`, foreignId=`${run}-foreign`;
  docs.push(db.collection('inspections').doc(id),db.collection('inspections').doc(foreignId));
  const ownRecord=report(owner.uid,owner.name,factoryA,id);
  await check('owner creates report',()=>setDoc(doc(owner.db,'inspections',id),ownRecord));
  await setDoc(doc(other.db,'inspections',foreignId),report(other.uid,other.name,factoryB,foreignId));
  await check('owner reads report',async()=>assert.equal((await getDoc(doc(owner.db,'inspections',id))).exists(),true));
  await check('same-factory admin reads report',async()=>assert.equal((await getDoc(doc(sameAdmin.db,'inspections',id))).exists(),true));
  await check('peer inspector denied',()=>denied(getDoc(doc(peer.db,'inspections',id))));
  await check('foreign admin denied',()=>denied(getDoc(doc(foreignAdmin.db,'inspections',id))));
  await check('unauthenticated report read denied',()=>denied(getDoc(doc(anon.db,'inspections',id))));
  await check('factory-scoped list works',async()=>assert.equal((await getDocs(query(collection(sameAdmin.db,'inspections'),where('factoryId','==',factoryA)))).size,1));
  await check('unscoped admin list denied',()=>denied(getDocs(collection(sameAdmin.db,'inspections'))));
  await check('owner cannot change role',()=>denied(updateDoc(doc(owner.db,'users',owner.uid),{role:'ADMIN'})));
  await check('owner cannot change factory',()=>denied(updateDoc(doc(owner.db,'users',owner.uid),{factoryId:factoryB})));
  await check('negative scoring denied',()=>denied(updateDoc(doc(owner.db,'inspections',id),{totalPoints:-1})));
  await check('cross-factory report mutation denied',()=>denied(updateDoc(doc(owner.db,'inspections',id),{factoryId:factoryB})));
  const bytes=await readFile(new URL('../src/assets/texinspect-hero.jpg',import.meta.url));
  const hash=createHash('sha256').update(bytes).digest('hex');
  const path=`evidence/${factoryA}/${owner.uid}/${id}/${hash}.jpg`;
  objects.push(path);
  await check('real JPEG uploaded by owner',()=>uploadBytes(ref(owner.storage,path),bytes,{contentType:'image/jpeg'}));
  await check('owner can download exact image bytes',async()=>assert.deepEqual(Buffer.from(await getBytes(ref(owner.storage,path))),bytes));
  await check('same-factory admin can download image',async()=>assert.deepEqual(Buffer.from(await getBytes(ref(sameAdmin.storage,path))),bytes));
  await check('peer cannot download image',()=>denied(getBytes(ref(peer.storage,path))));
  await check('foreign admin cannot download image',()=>denied(getBytes(ref(foreignAdmin.storage,path))));
  await check('anonymous image download denied',()=>denied(getBytes(ref(anon.storage,path))));
  await check('peer cannot overwrite owner evidence',()=>denied(uploadBytes(ref(peer.storage,path),bytes,{contentType:'image/jpeg'})));
  const badPath=`evidence/${factoryA}/${owner.uid}/${id}/${'0'.repeat(64)}.jpg`;objects.push(badPath);
  await check('invalid image MIME denied',()=>denied(uploadBytes(ref(owner.storage,badPath),new Uint8Array([1]),{contentType:'text/plain'})));
  await check('oversize image denied',()=>denied(uploadBytes(ref(owner.storage,badPath),new Uint8Array(5*1024*1024+1),{contentType:'image/jpeg'})));
  await check('foreign admin cannot delete report',()=>denied(deleteDoc(doc(foreignAdmin.db,'inspections',id))));
  const manager=await member('manager','MANAGER',factoryA);
  await check('manager can read reports and evidence in their factory',async()=>{
    assert.ok((await getDoc(doc(manager.db,'inspections',id))).exists());
    assert.deepEqual(Buffer.from(await getBytes(ref(manager.storage,path))),bytes);
  });
  await check('manager cannot update or delete an inspection',async()=>{
    await denied(updateDoc(doc(manager.db,'inspections',id),{customerName:'Blocked'}));
    await denied(deleteDoc(doc(manager.db,'inspections',id)));
  });
  await check('owner cannot set their own activation flag',()=>denied(updateDoc(doc(owner.db,'users',owner.uid),{active:false})));
  await db.collection('users').doc(owner.uid).update({active:false});
  await check('inactive session cannot read or write reports or photos',async()=>{
    await denied(getDoc(doc(owner.db,'inspections',id)));
    await denied(updateDoc(doc(owner.db,'inspections',id),{customerName:'Blocked'}));
    await denied(getBytes(ref(owner.storage,path)));
    await denied(uploadBytes(ref(owner.storage,path),bytes,{contentType:'image/jpeg'}));
  });
  console.log(`${passed} staging assertions passed.`);
} finally {
  // Admin cleanup touches only exact synthetic IDs/paths created by this run.
  const cleanup=await Promise.allSettled([...objects.map(path=>bucket.file(path).delete({ignoreNotFound:true})),...docs.map(ref=>ref.delete()),...users.map(uid=>authAdmin.deleteUser(uid))]);
  if(cleanup.some(r=>r.status==='rejected')){console.error(`Cleanup incomplete for synthetic run ${run}; remove only its QA records.`);process.exitCode=1;}
  await Promise.allSettled(clients.map(async c=>{await signOut(c.auth);await terminate(c.db);await deleteApp(c.app);}));
  await deleteAdmin(adminApp);
}
