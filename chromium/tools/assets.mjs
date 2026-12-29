// Check the fork's Island files against their SHA-256 manifest, the served
// paths and the shared Browser artwork in this checkout.
//   node chromium/tools/assets.mjs --check          verify, write nothing
//   node chromium/tools/assets.mjs --update=host.js refresh named existing files (repeatable)
//   node chromium/tools/assets.mjs --out=/durable    assemble a served folder
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
// The browser's single allowlist, read by GN and by the native fallback.
export const served=()=>fs.readFileSync(path.join(root,'blanc/island_resources/served.txt'),'utf8').split('\n').filter(Boolean);
export function islandFiles(spec=JSON.parse(fs.readFileSync(path.join(root,'blanc/island-assets.json')))){
 const files=new Map();
 const walk=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);
  if(e.isDirectory())walk(p);else files.set(path.relative(path.join(root,'blanc/island'),p).split(path.sep).join('/'),fs.readFileSync(p));}};
 walk(path.join(root,'blanc/island'));
 const problems=[];
 for(const [served,source] of Object.entries(spec.brandFiles)){
  const brand=fs.readFileSync(path.join(root,'..',source));
  if(!files.get(served)?.equals(brand))problems.push('brand copy differs '+served);
 }
 for(const [p,data] of files)if(spec.manifest[p]!==sha(data))problems.push((spec.manifest[p]?'changed ':'unlisted ')+p);
 for(const p of Object.keys(spec.manifest))if(!files.has(p))problems.push('missing '+p);
 for(const p of served())if(!spec.manifest[p])problems.push('served but unlisted '+p);
 return {files,problems};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const out=process.argv.find(a=>a.startsWith('--out='))?.slice(6);
 const updates=process.argv.filter(a=>a.startsWith('--update=')).map(a=>a.slice(9));
 if(Number(!!out)+Number(!!updates.length)+Number(process.argv.includes('--check'))!==1)
  throw Error('Usage: assets.mjs --check | --out=DIR | --update=FILE ...');
 const manifest=path.join(root,'blanc/island-assets.json');
 const spec=JSON.parse(fs.readFileSync(manifest));
 for(const name of updates){
  if(!Object.hasOwn(spec.manifest,name))throw Error('Unknown Island asset '+name);
  spec.manifest[name]=sha(fs.readFileSync(path.join(root,'blanc/island',name)));
 }
 const {files,problems}=islandFiles(spec);
 if(problems.length)throw Error('Island assets differ from the manifest:\n'+problems.join('\n'));
 if(updates.length)fs.writeFileSync(manifest,JSON.stringify(spec,null,2)+'\n');
 if(out){
  if(fs.existsSync(out))throw Error('Refusing to overwrite '+out);
  // Brand artwork follows the shared files in this checkout.
  for(const [served,source] of Object.entries(spec.brandFiles??{})){
   const brand=fs.readFileSync(path.join(root,'..',source));
   if(!files.get(served)?.equals(brand))problems.push('brand copy differs '+served);
  }
  if(problems.length)throw Error('Island assets differ from the brand files:\n'+problems.join('\n'));
  for(const [p,data] of files){const d=path.join(out,p);fs.mkdirSync(path.dirname(d),{recursive:true});fs.writeFileSync(d,data);}
 }
 console.log(`${files.size} island assets match the manifest`+(out?`; assembled in ${out}`:''));
}
