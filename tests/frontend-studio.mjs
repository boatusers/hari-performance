import test from 'node:test';
import assert from 'node:assert/strict';
import { buildICS, canaryLocalToUTC, publicLogoUrl } from '../public/studio.js';

test('La hora de Canarias es independiente de la zona local y valida cambios de hora',()=> {
  assert.equal(canaryLocalToUTC('2026-07-14T18:09'),'2026-07-14T17:09:00.000Z');
  assert.equal(canaryLocalToUTC('2026-12-14T18:09'),'2026-12-14T18:09:00.000Z');
  for(const time of ['2026-03-29T01:30','2026-10-25T01:30','2026-02-31T12:00','2026-07-14T24:00','2026-07-14']){
    assert.throws(()=>canaryLocalToUTC(time));
  }
});
test('El calendario usa UTC, duración, CRLF y evita propiedades inyectadas por título',()=> {
  const data = buildICS({id:'aa20c259-e71a-4586-923b-5673abe26778',starts_at:'2026-07-14T17:09:00.000Z',duration_minutes:45,title:'Entreno, test; \\uno\r\nLOCATION: falsa'},'hari.example',new Date('2026-07-13T10:00:00Z'));
  assert.ok(data.includes('DTSTART:20260714T170900Z\r\nDTEND:20260714T175400Z'));
  assert.ok(data.includes('SUMMARY:Entreno\\, test\\; \\\\uno\\nLOCATION: falsa'));
  assert.ok(!data.includes('\r\nLOCATION:'));
  assert.throws(()=>buildICS({id:'not-a-uuid'},'hari.example'));
});
test('Las líneas UTF-8 de calendario cumplen el límite de 75 bytes',()=> {
  const data = buildICS({id:'aa20c259-e71a-4586-923b-5673abe26778',starts_at:'2026-07-14T17:09:00.000Z',title:'ó'.repeat(80)},'hari.example');
  assert.ok(data.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  assert.ok(data.replace(/\r\n /g,'').includes('SUMMARY:'+'ó'.repeat(80)));
});
test('La imagen de marca se limita a enlaces HTTPS públicos sin credenciales ni parámetros',()=> {
  assert.equal(publicLogoUrl(' https://cdn.hari-fitness.com/logo.svg '),'https://cdn.hari-fitness.com/logo.svg');
  for(const candidate of ['', 'http://cdn.hari-fitness.com/logo.png', 'https://localhost/a.svg',
    'https://192.168.1.1/a.svg', 'https://0x7f000001/a.svg', 'https://[::1]/a.svg', 'https://service.internal/a.svg',
    'https://cdn.hari-fitness.com:8001/logo.svg', 'https://user:pass@cdn.hari-fitness.com/logo.svg',
    'https://cdn.hari-fitness.com/logo.svg?token=testing', 'https://cdn.hari-fitness.com/logo.svg#tracking',
    'https://cdn.hari-fitness.com/logo.svg\nfoo', 'https://cdn.hari-fitness.com/'+'a'.repeat(500)]){
    assert.equal(publicLogoUrl(candidate),null,candidate);
  }
});
