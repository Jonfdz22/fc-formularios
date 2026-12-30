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
    const stock=doc(db,'config/tintas_'+sid),viaje=doc(db,'traspasos/TR1');
    await assertFails(getDoc(stock));
    await perfil(['inventario']);
    await assertSucceeds(setDoc(stock,{registro:'{}'}));
    await assertFails(getDoc(doc(db,'config/preciosTintas')));
    await assertFails(setDoc(doc(db,'config/tintas_tercera'),{registro:'{}'}));
    await assertFails(setDoc(viaje,{pendiente:true}));
    await perfil([],true);
    await assertSucceeds(setDoc(viaje,{pendiente:true}));
    await perfil([]);
    const indice=doc(db,'respaldosSucursal/'+sid);
    await assertSucceeds(getDoc(indice));
    await assertFails(setDoc(indice,{resumen:'{}'}));
    await assertFails(getDoc(doc(db,'respaldosSucursal/tercera')));
    await assertFails(getDoc(doc(db,'config/respaldoCentral')));
    await assertFails(getDoc(doc(db,'config/equipo_tercera')));
    await assertSucceeds(getDoc(doc(db,'config/equipo_'+sid)));
    await assertSucceeds(getDoc(doc(db,'config/general')));
    await perfil([],true);
    await assertSucceeds(getDoc(doc(db,'config/respaldoCentral')));
    await assertSucceeds(getDoc(doc(db,'respaldosSucursal/tercera')));
    await perfil([]);
    const trabajo=doc(db,'usuarios/ana/trabajos/'+sid);
    const listas={listas:JSON.stringify({favoritas:['SW7102'],pausas:[]})};
    await assertSucceeds(getDoc(trabajo));
    await assertSucceeds(setDoc(trabajo,listas));
    await assertSucceeds(setDoc(trabajo,{listas:'{"favoritas":[],"pausas":[]}'}));
    await assertFails(setDoc(trabajo,{...listas,esAdmin:true}));
    await assertFails(setDoc(trabajo,{listas:1}));
    await assertFails(deleteDoc(trabajo));
    await assertFails(getDoc(doc(db,'usuarios/ana/trabajos/tercera')));
    await assertFails(setDoc(doc(db,'usuarios/ana/trabajos/tercera'),listas));
    const ajeno=doc(db,'usuarios/luis/trabajos/'+sid);
    await assertFails(getDoc(ajeno));
    await assertFails(setDoc(ajeno,listas));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'usuarios/ana/trabajos/'+sid)));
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
    await perfil(['restaurar']);
    await assertSucceeds(setDoc(ref,{d:'{}'}));
    await assertFails(setDoc(ref,{d:'{"a":2}'}));
    await perfil([],true);
    await assertFails(getDoc(ajeno));
    await assertSucceeds(setDoc(ref,{d:'{}'}));
  }
} finally { await env.cleanup(); }
