import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
const {values}=parseArgs({options:{origin:{type:'string',multiple:true},out:{type:'string'}},strict:true});
if(!values.origin?.length||!values.out) throw new Error('Provide one or more --origin values and --out file. No wildcard defaults.');
const origins=Array.from(new Set(values.origin.map(value=>{
  const url=new URL(value);
  if(url.origin!==value || (url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) throw new Error('Use an exact HTTPS origin or local development origin, without path/query/fragment.');
  return url.origin;
})));
await writeFile(values.out, JSON.stringify([{origin:origins,method:['GET'],maxAgeSeconds:3600}],null,2)+'\n',{flag:'wx'});
console.log(`Wrote CORS configuration for ${origins.length} explicit origin(s). No bucket was modified.`);
