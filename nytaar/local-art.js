'use strict';
/* Egne svarbilleder, der kun ligger på denne enhed (aldrig på nettet).
   Brugeren vælger ZIP-pakken (eller løse billeder med navne som r0-c1-q0.jpg) under Menu.
   Billederne gemmes i browserens IndexedDB og vises i facit-visningen ligesom de andre svarbilleder. */
(function(){
  const DB='nytaar-local-art',ST='img',KEYRE=/(?:^|\/)(r\d+-c\d+-(?:q|res)\d+)\.(?:jpe?g|png|webp)$/i;
  window.LOCALART=new Map();
  const open=()=>new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(ST);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
  async function loadAll(){try{const db=await open();const tx=db.transaction(ST,'readonly'),s=tx.objectStore(ST);
    const keys=await new Promise(r=>{const q=s.getAllKeys();q.onsuccess=()=>r(q.result)});
    const vals=await new Promise(r=>{const q=s.getAll();q.onsuccess=()=>r(q.result)});
    for(const u of LOCALART.values())URL.revokeObjectURL(u);LOCALART.clear();
    keys.forEach((k,i)=>LOCALART.set(k,URL.createObjectURL(vals[i])))}catch(e){}return LOCALART.size}
  async function put(map){const db=await open();const tx=db.transaction(ST,'readwrite'),s=tx.objectStore(ST);
    for(const [k,b] of map)s.put(b,k);await new Promise((r,j)=>{tx.oncomplete=r;tx.onerror=()=>j(tx.error)})}
  window.localArtClear=async function(){const db=await open();const tx=db.transaction(ST,'readwrite');tx.objectStore(ST).clear();await new Promise(r=>tx.oncomplete=r);return loadAll()};
  // lille ZIP-læser (stored + deflate), også ZIP inde i ZIP
  async function inflate(u8){const ds=new DecompressionStream('deflate-raw');const out=new Blob([u8]).stream().pipeThrough(ds);return new Uint8Array(await new Response(out).arrayBuffer())}
  async function unzip(buf,found){const u=new Uint8Array(buf),dv=new DataView(buf);let e=-1;
    for(let i=u.length-22;i>=Math.max(0,u.length-70000);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
    if(e<0)throw new Error('Ikke en ZIP-fil');
    const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const td=new TextDecoder();
    for(let k=0;k<n;k++){if(dv.getUint32(p,true)!==0x02014b50)break;
      const meth=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
      const name=td.decode(u.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
      const isZip=/\.zip$/i.test(name),m=name.match(KEYRE);if(!isZip&&!m)continue;
      const lnl=dv.getUint16(off+26,true),lxl=dv.getUint16(off+28,true),start=off+30+lnl+lxl;
      let data=u.slice(start,start+csize);if(meth===8)data=await inflate(data);else if(meth!==0)continue;
      if(isZip){try{await unzip(data.buffer,found)}catch(e){}}else found.set(m[1].toLowerCase(),new Blob([data],{type:/png$/i.test(name)?'image/png':'image/jpeg'}))}}
  // keep(key) afgør, hvilke billeder der gemmes (fx kun dem, der ikke allerede ligger på siden)
  window.localArtImport=async function(files,keep){const found=new Map();
    for(const f of files){const m=f.name.match(KEYRE);
      if(/\.zip$/i.test(f.name))await unzip(await f.arrayBuffer(),found);else if(m)found.set(m[1].toLowerCase(),f)}
    for(const k of [...found.keys()])if(keep&&!keep(k))found.delete(k);
    if(found.size)await put(found);await loadAll();return found.size};
  window.localArtReady=loadAll();
})();
