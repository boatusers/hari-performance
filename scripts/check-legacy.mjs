import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import assert from 'node:assert/strict';
const origin='https://hari.test';
const map=new Map();
const storage={
 getItem:key=>map.get(key),
 setItem:(key,value)=>map.set(key,value)
};
const context=createContext({Intl,URL,URLSearchParams});
const source=readFileSync(new URL('../public/legacy-tools.js',import.meta.url),'utf8');
const lib=runInContext(source+'\nHariLegacy',context);

assert.equal(lib.canaryLocalToISO('2026-01-19T18:00'),'2026-01-19T18:00:00.000Z');
assert.equal(lib.canaryLocalToISO('2026-07-19T18:00'),'2026-07-19T17:00:00.000Z');
assert.throws(()=>lib.canaryLocalToISO('2026-03-29T01:30'),/no existe/);
assert.throws(()=>lib.canaryLocalToISO('2026-10-25T01:30'),/se repite/);
assert.throws(()=>lib.canaryLocalToISO('2026-02-30T01:30'),/válidas/);
assert.equal(lib.privateLink(origin,'demo-id','mock-token'),origin+'/#r=demo-id&t=mock-token');
assert.equal(lib.safeLink(origin+'/?r=demo-id&t=mock-token',origin),origin+'/?r=demo-id&t=mock-token');
for(const invalid of ['https://unrelated.test/#r=foo&t=bar','javascript:alert(1)','/?r=missing','/admin.html?r=x&t=y']) {
 assert.equal(lib.safeLink(invalid,origin),null);
}
assert.equal(lib.changeReservation(storage,origin,'mock-id',{url:lib.privateLink(origin,'mock-id','token'),titulo:'Fuerza'}),true);
assert.equal(lib.getReservations(storage,origin)[0].titulo,'Fuerza');
assert.equal(lib.changeReservation(storage,origin,'mock-id',{titulo:'Movilidad',fecha:'2026-12-10',estado:'espera'}),true);
assert.equal(lib.getReservations(storage,origin)[0].titulo,'Movilidad');
assert.equal(lib.getReservations(storage,origin)[0].estado,'espera');
assert.equal(lib.changeReservation(storage,origin,'mock-id',null),true);
assert.equal(lib.getReservations(storage,origin).length,0);
assert.equal(lib.getReservations({getItem(){throw Error()}},origin).length,0);
console.log('OK: Canarias invierno/verano y horas ambiguas/no válidas, enlaces personales y estado local de reserva.');
