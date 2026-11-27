import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {Script,createContext} from 'node:vm';
import assert from 'node:assert/strict';
const base = new URL('../public/',import.meta.url);
const read=name=>readFileSync(new URL(name,base),'utf8');
for(const name of readdirSync(base)){
 if(!name.endsWith('.html')) continue;
 const html=read(name);
 for(const [,src] of html.matchAll(/(?:src|href)="(\/[^"?#]*)"/g)){
  if(src!=='/') assert.ok(existsSync(new URL(src.slice(1),base)),`${name}: missing ${src}`);
 }
 for(const [,body] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)){
  new Script(body.replace(/^\s*import .*?;\s*$/mg,''),{filename:name});
 }
 assert.ok(!html.includes('sb_secret_')&&!html.includes('service_role'),'No server secrets in public files');
}
for(const name of ['manifest.json','manifest-alumnos.json']){
 const m=JSON.parse(read(name));
 assert.ok(existsSync(new URL(m.start_url.slice(1),base)));
 for(const icon of m.icons) assert.ok(existsSync(new URL(icon.src.slice(1),base)));
}
const source=read('index.html');
const show=source.match(/const mostrarGestion = .*?; };/)[0];
const element={};const ctx=createContext({$:()=>element});
new Script(`${show}\nmostrarGestion('Tu reserva se ha cancelado correctamente.','success')`).runInContext(ctx);
assert.equal(element.textContent,'Tu reserva se ha cancelado correctamente.');
assert.equal(element.className,'message success');
assert.equal(element.hidden,false);
assert.ok(source.includes("location.replace('/alumnos.html')"));
for(const name of ['index.html','admin.html','alumnos.html']) assert.ok(read(name).includes("timeZone:'Atlantic/Canary'"));
new Script(read('install.js'));new Script(read('sw.js'));
console.log('OK: HTML links, JS syntax, PWA assets, Canary timezone, entry page and booking messages.');
