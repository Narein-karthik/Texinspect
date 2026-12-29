import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { initializeApp, applicationDefault, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { planFactoryBackfill } from './factoryBackfillPlan.mjs';

const { values: args } = parseArgs({options: {project:{type:'string'}, mapping:{type:'string'}, plan:{type:'string'}, 'trust-existing':{type:'boolean'}, apply:{type:'boolean'}, 'confirm-project':{type:'string'}, 'backup-confirmed':{type:'boolean'}}, strict:true});
if (!args.project || !/^[a-z][a-z0-9-]{4,29}$/.test(args.project) || !args.plan) throw new Error('Explicit --project ID and --plan file are required. Default is dry run.');
if (args.apply && (args['confirm-project'] !== args.project || !args['backup-confirmed'])) throw new Error('Apply requires exact --confirm-project and --backup-confirmed.');
if (process.env.FIRESTORE_EMULATOR_HOST && !args.project.startsWith('demo-')) throw new Error('Refusing ambiguous live-project target with emulator enabled.');
const mapping = args.mapping ? JSON.parse(await readFile(args.mapping,'utf8')) : {projectId:args.project, assignments:{}};
if (mapping.projectId !== args.project || !mapping.assignments || Array.isArray(mapping.assignments) || typeof mapping.assignments !== 'object') throw new Error('Verified mapping must identify the same project and include an assignments object.');
const policy = { assignments:mapping.assignments, trustExisting:!!args['trust-existing'] };
const app=initializeApp({credential:applicationDefault(),projectId:args.project});
const db=getFirestore(app);
const stamp = doc => `${doc.updateTime.seconds}:${doc.updateTime.nanoseconds}`;
const signature = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function snapshotPlan() {
  const [users,reports]=await Promise.all([db.collection('users').select('id','factoryId').get(), db.collection('inspections').select('inspectorId','factoryId').get()]);
  const observedUsers=users.docs.map(d=>({id:d.id,profileId:d.get('id'),factoryId:d.get('factoryId'),updateTime:stamp(d)}));
  const observedReports=reports.docs.map(d=>({id:d.id,ownerId:d.get('inspectorId'),factoryId:d.get('factoryId'),updateTime:stamp(d)}));
  const body = planFactoryBackfill(observedUsers, observedReports, policy);
  return {projectId:args.project, ...body, fingerprint:signature({projectId:args.project,policy,observedUsers,observedReports,body})};
}
try {
  const current=await snapshotPlan();
  if (!args.apply) {
    await writeFile(args.plan,JSON.stringify(current,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({mode:'dry-run',project:args.project,...current.counts}));
    if(current.counts.blockers) process.exitCode=2;
  } else {
    const approved=JSON.parse(await readFile(args.plan,'utf8'));
    if (approved.projectId!==args.project || approved.fingerprint!==current.fingerprint || JSON.stringify(approved.actions)!==JSON.stringify(current.actions)) throw new Error('Plan is stale or was edited. Run a new dry run and review it.');
    if (current.counts.blockers) throw new Error('Resolve all ambiguous assignments and conflicts before applying.');
    let updated=0;
    for(const action of current.actions) {
      const ref=db.collection(action.kind==='user'?'users':'inspections').doc(action.id);
      await db.runTransaction(async tx=>{
        const doc=await tx.get(ref);
        if (!doc.exists || stamp(doc)!==action.updateTime) throw new Error('Document changed; stop and re-plan.');
        const existing=doc.get('factoryId');
        if (existing!==undefined && existing!==null && existing!=='') throw new Error('Refusing to overwrite existing factoryId.');
        if(action.kind==='inspection') {
          const owner=await tx.get(db.collection('users').doc(action.ownerId));
          if(!owner.exists || owner.get('factoryId')!==action.factoryId || doc.get('inspectorId')!==action.ownerId) throw new Error('Owner assignment changed.');
        }
        tx.update(ref,{factoryId:action.factoryId});
      });
      updated++;
    }
    console.log(JSON.stringify({mode:'apply',project:args.project,updated}));
  }
} finally {await deleteApp(app);}
