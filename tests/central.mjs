import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash,randomUUID,webcrypto} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const indices={},props={},blob=b=>({getBytes:()=>Array.from(Buffer.from(b))});
let resumen,bytes,primera,fallo=false;
const ctx={
  Utilities:{formatDate:()=> 'hoy',getUuid:randomUUID,newBlob:blob,
    gzip:b=>blob(gzipSync(Buffer.from(b.getBytes()))),DigestAlgorithm:{},
    computeDigest:(_,b)=>createHash('sha256').update(Buffer.from(b)).digest()},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,
    setProperties:v=>Object.assign(props,v)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  crypto:webcrypto,Response,DecompressionStream
};
for(const f of ['central/Codigo.js','js/central.js']) runInNewContext(readFileSync(f,'utf8'),ctx);
ctx.llamar=(url,op)=>{
  const result=x=>({getContentText:()=>JSON.stringify(x)});
  if(url.endsWith(':batchGet')){
    const [name,status]=JSON.parse(op.payload).documents;
    if(name.includes('/config/tintas_')) return result([{found:{fields:{registro:{stringValue:'{"revision":7}'}}}}]);
    if(name.endsWith('/config/preciosTintas')) return result([{missing:name}]);
    const values=['shagun','chapala'].map(id=>({mapValue:{fields:{id:{stringValue:id}}}}));
    return result([{found:{name,fields:{sucursales:{arrayValue:{values}}}},readTime:new Date().toISOString()},
      resumen?{found:{name:status,fields:resumen,updateTime:'fecha'}}:{missing:status}]);
  }
  if(url.includes('/respaldosSucursal/')){
    assert.equal(op.method,'patch');
    indices[url.split('/').pop()]=JSON.parse(JSON.parse(op.payload).fields.resumen.stringValue);
    return result({});
  }
  if(url.includes('currentDocument.')){
    assert.equal(op.method,'patch');
    resumen=JSON.parse(op.payload).fields;
    return result({});
  }
  if(url.includes('pageSize=')){
    if(url.includes('/documents/clientes?')) return result({documents:[{name:'clientes/1',fields:{d:{stringValue:'{}'}}},
      {name:'clientes/2',fields:{borrado:{booleanValue:true}}}]});
    return result({});
  }
  if(url.includes('fields=files'))return result({files:[]});
  if(url.includes('uploadType=')){
    const b=Buffer.from(op.payload);
    bytes=b.subarray(b.indexOf(Buffer.from([31,139])),b.lastIndexOf('\r\n--relma_'));
    primera??=new Blob([bytes]);
  }
  if(url.includes('alt=media')) return {getContent:()=>fallo?[0]:bytes};
  return result({id:randomUUID()});
};
assert.equal(ctx.respaldar(),true);
const grupos=()=>JSON.parse(resumen.resumen.stringValue).grupos;
const copia=grupos()['suc-shagun'].copias[0];
assert.ok(grupos()['suc-chapala'] && grupos().general);
assert.deepEqual(indices.shagun.copias,[{fecha:copia.fecha,bytes:copia.bytes}]);
assert.deepEqual(Object.keys(indices).sort(),['chapala','shagun']);
const datos=await ctx.verificarCentral(primera,copia,'shagun');
assert.equal(datos.fc_clientes.length,1);
assert.equal(datos.inventario.revision,7);
await assert.rejects(ctx.verificarCentral(primera,copia,'chapala'),/sucursal/);
await assert.rejects(ctx.verificarCentral(primera,{...copia,sha:'x'},'shagun'),/coincide/);
fallo=true;
assert.equal(ctx.respaldar(),false);
assert.deepEqual(grupos()['suc-shagun'].copias,[copia]);
assert.ok(grupos().general.error && indices.shagun.pendiente);
props.lecturas='5000';
assert.throws(()=>ctx.respaldar(),/Límite/);
const writes=[];
Object.assign(ctx,{sesionDriveValida:()=>true,sucursalTrabajo:()=>'shagun',navigator:{onLine:true},
  SYNC:{activo:true,listo:true,known:{}},SYNC_COLS:{clientes:{get:()=>[],ts:Date.now}},
  firebase:{firestore:{FieldValue:{serverTimestamp:Date.now}}},_quienSync:()=>'admin',
  fcCol:()=>({doc:id=>id}),fcDb:{runTransaction:f=>f({get:id=>({exists:id==='1',data:()=>({})}),set:id=>writes.push(id)})}});
const filas=['1','2'].map(id=>({k:'clientes',registro:{id}}));
await assert.rejects(ctx.recuperarCentral(filas,'chapala'),/sucursal/);
assert.equal(await ctx.recuperarCentral(filas,'shagun'),1);
assert.deepEqual(writes,['2']);
console.log('Respaldo central OK');
