import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const base = process.env.HARI_BROWSER_TOOLS;
if (!base) throw new Error('Configura HARI_BROWSER_TOOLS con el directorio que contiene playwright-core.');
const require = createRequire(path.join(path.resolve(base),'package.json'));
const {chromium} = require('playwright-core');
const server = 'https://hari.test';
const files = new URL('../public/',import.meta.url);
const studio='aa20c259-e71a-4586-923b-5673abe26778';
const client='bb20c259-e71a-4586-923b-5673abe26778';
const session='cc20c259-e71a-4586-923b-5673abe26778';
const logo='https://cdn.hari-fitness.com/logo.svg';
const future=new Date(Date.now()+86400000).toISOString();
const updates=[];
const models={
 hari_studios:[{id:studio,name:'Estudio de prueba',color:'#a8112b',logo_url:logo}],
 hari_members:[{user_id:client,studio_id:studio,role:'client',display_name:'Persona de prueba'}],
 hari_sessions:[{id:session,title:'Agenda de prueba',starts_at:future,capacity:4,kind:'group',duration_minutes:45}],
 hari_bookings:[],hari_passes:[],hari_templates:[],hari_assignments:[],hari_workout_logs:[],hari_notices:[]
};
const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const errors=[];
  let role='disabled';
  page.on('pageerror',error=>errors.push(error.message));
  await page.exposeFunction('hariMock',({method,table,payload})=>{
    if(method==='rpc'){
      updates.push({table,payload});
      if(table==='hari_book'){
        models.hari_bookings=[{id:'dd20c259-e71a-4586-923b-5673abe26778',session_id:session,user_id:client,status:'waitlisted'}];
        return {data:{status:'waitlisted'}};
      }
      if(table==='hari_create_invite')return {data:{token:'synthetic-token-for-testing',expires_at:future}};
    }
    if(method==='insert'){updates.push({table,payload});models[table].unshift({...payload,created_at:new Date().toISOString()});return {data:null};}
    if(table==='hari_members')return {data:role==='trainer'?[{...models.hari_members[0],role:'trainer'}]:models[table]};
    return {data:models[table]??[]};
  });
  const mockModule = `
    const query=(table,method='get',payload)=>({
      select(){return this},eq(){return this},in(){return this},gte(){return this},order(){return this},limit(){return this},
      insert(input){return query(table,'insert',input)},then(resolve,reject){return window.hariMock({method,table,payload}).then(resolve,reject);}
    });
    let signedIn=false;
    export function createClient(){
      return {from:table=>query(table),rpc:(table,payload)=>window.hariMock({method:'rpc',table,payload}),auth:{
        getSession:async()=>({data:{session:signedIn?{}:null}}),signInWithPassword:async()=>{signedIn=true;return {data:{}}},
        getUser:async()=>({data:{user:{id:'${client}'}}}),signOut:async()=>{signedIn=false;return {}}}};
    }
  `;
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.href===logo){
      assert.equal(route.request().headers().referer,undefined);
      return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="red"/></svg>'});
    }
    if(url.hostname==='cdn.jsdelivr.net') return route.fulfill({contentType:'text/javascript',body:mockModule,headers:{'Access-Control-Allow-Origin':server}});
    if(url.origin!==server) return route.abort();
    const name=url.pathname.slice(1);
    if(!/^studio(?:-config)?\.(?:html|css|js)$/.test(name))return route.abort();
    if(name==='studio-config.js')return route.fulfill({contentType:'text/javascript',body:`export const HARI_STUDIO_CONFIG={enabled:${role!=='disabled'},url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_fake'}`});
    return route.fulfill({contentType:name.endsWith('html')?'text/html':name.endsWith('js')?'text/javascript':'text/css',body:await readFile(new URL(name,files))});
  });
  await page.goto(server+'/studio.html');
  await page.getByText('Área privada aún no disponible').waitFor();
  assert.equal(await page.getByRole('button',{name:'Entrar',exact:true}).isVisible(),false);
  for(const persona of ['client','trainer']){
    role=persona;
    await page.goto(server+'/studio.html');
    await page.locator('#signin').getByLabel('Correo').fill('mock@example.com');
    await page.locator('#signin').getByLabel('Contraseña').fill('synthetic-password-never-reused');
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByText('Agenda de prueba',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
    await page.waitForFunction(url=>{const img=document.getElementById('studio-logo');return img.src===url&&img.naturalWidth===48;},logo);
    if (persona==='client') {
      assert.equal(await page.getByText('Identidad del estudio').count(),0);
      await page.getByRole('button',{name:'Apuntarme',exact:true}).click();
      await page.getByText('Añadido a la lista de espera.').waitFor();
      assert.equal(updates.at(-1).payload.p_session_id,session);
      await page.getByLabel('Comentario de entrenamiento').fill('Entrenamiento de prueba');
      await page.getByRole('button',{name:'Guardar comentario',exact:true}).click();
      await page.getByText('Comentario guardado.').waitFor();
      assert.deepEqual(updates.at(-1).payload.sets,[]);
      assert.equal(updates.at(-1).payload.user_id,client);
    } else {
      await page.getByText('Identidad del estudio').waitFor();
      await page.getByRole('button',{name:'Generar invitación',exact:true}).click();
      await page.getByRole('link',{name:'Abrir enlace privado'}).waitFor();
      assert.ok((await page.getByRole('link',{name:'Abrir enlace privado'}).getAttribute('href')).endsWith('#invite=synthetic-token-for-testing'));
    }
    await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click();
    await page.getByText('Sesión cerrada.').waitFor();
    assert.equal(await page.getByText('Agenda de prueba',{exact:true}).count(),0);
    assert.equal(await page.locator('#studio-logo').getAttribute('src'),'./logo.png');
  }
  assert.deepEqual(errors,[]);
  console.log('Studio portal: disabled config, mobile student/trainer flows, enrollment, note, invite and logout passed (mock Supabase).');
} finally { await browser.close(); }
