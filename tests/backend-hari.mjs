import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// Pass the installed local PGlite entry-point (file URL or absolute path).
const { PGlite } = await import(process.env.HARI_PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const sql = (query, params=[]) => db.query(query, params);
const row = async (q,p) => (await sql(q,p)).rows[0];
const value = async (q,p) => Object.values(await row(q,p))[0];
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const first=id(100), second=id(200), a=id(1), b=id(2), c=id(3), d=id(4), e=id(5), guest=id(6), sessionA=id(101), sessionB=id(201);
async function as(user) {
  await db.exec('reset role; set role authenticated;');
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[user]);
}
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
  `);
  await db.exec(await readFile(new URL('../backend/hari-v2.sql',import.meta.url), 'utf8'));
  for(const uid of [a,b,c,d,e,guest]) await sql('insert into auth.users values ($1)',[uid]);
  await sql("insert into public.hari_studios(id,slug,name) values ($1,'studio-uno','Estudio Uno'),($2,'studio-dos','Estudio Dos')",[first,second]);
  await sql("insert into public.hari_members(studio_id,user_id,role,display_name) values ($1,$2,'trainer','Entrenador A'),($1,$3,'client','Alumno B'),($1,$4,'client','Alumno C'),($5,$6,'trainer','Entrenador D'),($5,$7,'client','Alumno E')",[first,a,b,c,second,d,e]);
  await sql("insert into public.hari_sessions(id,studio_id,title,starts_at,capacity,kind) values ($1,$2,'Individual A',now()+interval '1 day',1,'individual'),($3,$4,'Grupo D',now()+interval '1 day',2,'group')",[sessionA,first,sessionB,second]);
  await as(a);
  assert.deepEqual((await sql('select id from public.hari_studios')).rows,[{id:first}]);
  assert.deepEqual((await sql('select id from public.hari_sessions')).rows,[{id:sessionA}]);
  assert.equal((await sql('select * from public.hari_members')).rows.length,3);
  const pass=await value('insert into public.hari_passes(studio_id,user_id,total_sessions,remaining_sessions) values($1,$2,2,2) returning id',[first,c]);
  const template=await value("insert into public.hari_templates(studio_id,title,exercises) values($1,'Rutina base','[]') returning id",[first]);
  const assignment=await value('insert into public.hari_assignments(studio_id,user_id,template_id) values($1,$2,$3) returning id',[first,c,template]);
  const invite=await value('select public.hari_create_invite($1)',[first]);
  assert.match(invite.token,/^[0-9a-f]{64}$/);
  await as(guest);
  assert.equal((await sql('select id from public.hari_studios')).rows.length,0);
  assert.deepEqual(await value('select public.hari_accept_invite($1)',[invite.token]),{studio_id:first,role:'client'});
  await assert.rejects(value('select public.hari_accept_invite($1)',[invite.token]),/invite_unavailable/);
  assert.equal(await value("select public.hari_set_display_name($1,'Alumno G')",[first]),true);
  await as(b);
  assert.deepEqual((await sql('select user_id from public.hari_members')).rows,[{user_id:b}]);
  const bookB=await value('select public.hari_book($1)',[sessionA]);
  assert.equal(bookB.status,'confirmed');
  assert.deepEqual(await value('select public.hari_book($1)',[sessionA]),bookB);
  await as(c);
  const bookC=await value('select public.hari_book($1)',[sessionA]);
  assert.equal(bookC.status,'waitlisted');
  assert.deepEqual((await sql('select id from public.hari_bookings')).rows,[{id:bookC.id}]);
  assert.deepEqual((await sql('select id from public.hari_templates')).rows,[{id:template}]);
  await sql("insert into public.hari_workout_logs(studio_id,user_id,assignment_id,sets,week_note) values ($1,$2,$3,$4,null)",[first,c,assignment,JSON.stringify([{exercise:'Sentadilla',sets:3,reps:8}])]);
  await sql("insert into public.hari_workout_logs(studio_id,user_id,week_note) values ($1,$2,'Semana completada')",[first,c]);
  await as(b);
  assert.equal((await sql('select id from public.hari_templates')).rows.length,0);
  assert.equal((await sql('select id from public.hari_workout_logs')).rows.length,0);
  assert.equal((await value('select public.hari_cancel($1)',[bookB.id])).status,'cancelled');
  await as(c);
  assert.equal(await value('select status from public.hari_bookings where id=$1',[bookC.id]),'confirmed');
  const notice=await value('select id from public.hari_notices');
  assert.equal(await value('select public.hari_read_notice($1)',[notice]),true);
  assert.ok(await value('select read_at from public.hari_notices where id=$1',[notice]));
  await as(a);
  const debit=await value('select public.hari_attend($1)',[bookC.id]);
  assert.deepEqual(debit,{id:bookC.id,status:'attended',pass_consumed:true,remaining_sessions:1,already_applied:false});
  assert.deepEqual(await value('select public.hari_attend($1)',[bookC.id]),{...debit,already_applied:true});
  assert.equal(await value('select remaining_sessions from public.hari_passes where id=$1',[pass]),1);
  assert.equal((await sql('select id from public.hari_workout_logs')).rows.length,2);
  await as(d);
  assert.deepEqual((await sql('select id from public.hari_sessions')).rows,[{id:sessionB}]);
  assert.equal((await sql('select id from public.hari_bookings')).rows.length,0);
  assert.equal((await sql('select id from public.hari_workout_logs')).rows.length,0);
  await as(e);
  const bookE=await value('select public.hari_book($1)',[sessionB]);
  await as(d);
  assert.deepEqual(await value('select public.hari_cancel_session($1)',[sessionB]),{id:sessionB,status:'cancelled',affected:1});
  await as(e);
  assert.equal(await value('select status from public.hari_bookings where id=$1',[bookE.id]),'cancelled');
  assert.equal((await sql('select id from public.hari_notices')).rows.length,1);
  await db.exec('reset role; set role anon;');
  await assert.rejects(sql('select id from public.hari_studios'),/permission denied/);
  console.log('HARI backend: membership, 2 isolated studios, one-use invitation, waitlist, announcement, attendance credit and own workout logs pass.');
} finally {
  await db.close();
}
