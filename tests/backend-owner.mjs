import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.HARI_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite(),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated;`);
 for(const f of ['hari-v2.sql','hari-owner-activation.sql'])await db.exec(await readFile(new URL('../backend/'+f,import.meta.url),'utf8'));
 await db.query("insert into auth.users values($1,'owner@example.test',null),($2,'guest@example.test',now())",[id(1),id(2)]);
 await db.query("insert into public.hari_studios(id,slug,name) values($1,'fixture-studio','Fixture Studio')",[id(3)]);
 await db.query("insert into hari_private.hari_owner_setup(studio_id,owner_email) values($1,'owner@example.test')",[id(3)]);
 const invoke=async i=>{
  await db.exec('reset role; set role authenticated;');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(i)]);
  return (await db.query('select public.hari_claim_owner() as result')).rows[0].result;
 };
 assert.equal(await invoke(2),false);
 assert.equal(await invoke(1),false);
 await db.exec('reset role;');
 await db.query('update auth.users set email_confirmed_at=now() where id=$1',[id(1)]);
 assert.equal(await invoke(1),true);
 assert.equal(await invoke(1),true);
 assert.deepEqual((await db.query('select user_id,role from public.hari_members')).rows,[{user_id:id(1),role:'trainer'}]);
 assert.equal(await invoke(2),false);
 await db.exec('reset role; set role anon;');
 await assert.rejects(db.query('select public.hari_claim_owner()'),/permission denied/);
 console.log('HARI owner claim: only the configured verified email, idempotent and denied to anonymous.');
}finally{await db.close()}
