// Se ejecuta solo contra un emulador local con un proyecto ficticio.
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {readFileSync} from 'node:fs';
import {doc,setDoc,getDoc,deleteDoc} from 'firebase/firestore';
const env = await initializeTestEnvironment({projectId:'demo-relma',
  firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('docs/firestore.rules','utf8')}});
try {
  for(const sid of ['shagun','otra']){
    const ruta=sid==='shagun'?'historial/t':'sucursales/otra/historial/t';
    const perfil=async (ajustes,admin=false)=>env.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),'usuarios/ana'),{estado:'activo',esAdmin:admin,sucursal:sid,ajustes});
    });
    const db=env.authenticatedContext('ana').firestore(), ref=doc(db,ruta);
    await perfil([]);
    await assertSucceeds(setDoc(ref,{d:'{}'}));
    await assertSucceeds(getDoc(ref));
    await assertFails(setDoc(ref,{d:'{"a":1}'}));
    await assertFails(setDoc(ref,{borrado:true}));
    await assertFails(deleteDoc(ref));
    await assertFails(getDoc(doc(db,'sucursales/tercera/historial/t')));
    await perfil(['editar']);
    await assertSucceeds(setDoc(ref,{d:'{"a":1}'}));
    await assertFails(setDoc(ref,{borrado:true}));
    await perfil(['eliminar']);
    await assertSucceeds(setDoc(ref,{borrado:true}));
    await assertFails(setDoc(ref,{d:'{}'}));
    await perfil([],true);
    await assertSucceeds(setDoc(ref,{d:'{}'}));
  }
} finally { await env.cleanup(); }
