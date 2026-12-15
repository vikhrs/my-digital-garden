const {PGlite}=require(process.env.AREV_PGLITE_MODULE||'@electric-sql/pglite');
const {randomUUID,webcrypto}=require('node:crypto'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),wire=require('./wire-fixture.cjs');
(async()=>{
 const db=new PGlite(), a=randomUUID(),b=randomUUID(),c=randomUUID(),ses=randomUUID(), sesC=randomUUID(), other=randomUUID();
 const nop=()=>{};
 async function as(id,sess,fn){
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[id,JSON.stringify({session_id:sess})]);
  await db.exec("SET ROLE authenticated");
  try{return await fn()}finally{await db.exec("RESET ROLE")}
 }
 const get=async(q,p)=>(await db.query(q,p)).rows[0];
 const rpc=async(name,p)=>Object.values(await get('SELECT public.arev_delayed_'+name+'_v1('+p.map((_,i)=>'$'+(i+1)).join(',')+')',p))[0];
 const future=new Date(Date.now()+90000);
 const queue=(id,ct,peer=b,user=a,due=future)=>rpc('queue',[id,user,'alice',peer,'bob',due.toISOString(),ct]);
 const check=async(q,expected)=>assert.deepEqual((await db.query(q)).rows,expected);
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth; grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key,banned_until timestamptz,deleted_at timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users,not_after timestamptz);
 create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
 create function auth.jwt() returns jsonb language sql stable as $f$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $f$;
 create table public.profiles(id uuid unique references auth.users on delete cascade,username text primary key,family_code text,is_banned boolean default false);
 create table public.relay(id bigint generated always as identity primary key,topic text not null,msg text not null,at timestamptz not null default now());
 `);
 await db.query('INSERT INTO auth.users(id) values($1),($2),($3),($4)',[a,b,c,other]);
 await db.query('INSERT INTO auth.sessions(id,user_id) values($1,$2),($3,$4)',[ses,a,sesC,c]);
 await db.query("INSERT INTO public.profiles(id,username) values($1,'alice'),($2,'bob'),($3,'claire')",[a,b,c]);
 await db.exec(fs.readFileSync(path.join(__dirname,'001_queue.sql'),'utf8'));
 const encrypted='2.'+'A'.repeat(16)+'.'+'B'.repeat(53);
 await assert.rejects(as(a,ses,()=>queue(randomUUID(),encrypted)),/not eligible/);
 await db.query('INSERT INTO arev_delayed_v1.pilot values($1),($2)',[a,b]);
 const j1=randomUUID(), j2=randomUUID(), j3=randomUUID();
 await assert.rejects(as(c,sesC,()=>queue(j1,encrypted)),/not authorized/);
 await assert.rejects(as(a,ses,()=>queue(j1,'raw private text')),/invalid/);
 await assert.rejects(as(a,sesC,()=>queue(j1,encrypted)),/not eligible/);
 assert.equal(await as(a,ses,()=>queue(j1,encrypted)),'waiting');
 assert.equal(await as(a,ses,()=>queue(j1,encrypted)),'waiting');
 await assert.rejects(as(a,ses,()=>queue(j1,encrypted+'X')),/unavailable/);
 assert.equal(await as(c,sesC,()=>rpc('cancel',[j1])),'missing');
 assert.equal(await as(c,sesC,()=>rpc('status',[j1])),'missing');
 await assert.rejects(as(a,ses,()=>db.exec('SELECT * FROM arev_delayed_v1.pending')),/permission denied/);
 await assert.rejects(as(a,ses,()=>db.exec('SELECT arev_delayed_v1.deliver(20)')),/permission denied/);
 assert.equal(await as(a,ses,()=>queue(j2,encrypted)),'waiting');
 assert.equal(await as(a,ses,()=>rpc('cancel',[j2])),'cancelled');
 assert.equal(await as(a,ses,()=>rpc('cancel',[j2])),'cancelled');
 await check('select arev_delayed_v1.deliver(20) as sends',[{sends:0}]);
 await db.query("update arev_delayed_v1.pending set due_at=now()-interval '2 seconds' where id=$1",[j1]);
 await db.exec('BEGIN');await check('select arev_delayed_v1.deliver(20) as sends',[{sends:1}]);await db.exec('ROLLBACK');
 await check('select count(*)::int as n from public.relay',[{n:0}]);
 await check('select arev_delayed_v1.deliver(20) as sends',[{sends:1}]);await check('select arev_delayed_v1.deliver(20) as sends',[{sends:0}]);
 await check('select topic,msg from public.relay',[{topic:'af_d36b471cee54e0072a7d711f145a0d836575a3b0',msg:encrypted}]);
 assert.equal(await as(a,ses,()=>rpc('cancel',[j1])),'delivered');
 await as(a,ses,()=>queue(j3,encrypted));
 await db.query("update arev_delayed_v1.pending set due_at=now()-interval '2 seconds' where id=$1",[j3]);
 await db.query("update public.profiles set username='bob_old' where id=$1",[b]);
 await db.query("insert into public.profiles(id,username) values ($1,'bob')",[other]);
 await check('select arev_delayed_v1.deliver(20) as sends',[{sends:0}]);
 assert.equal(await as(a,ses,()=>rpc('status',[j3])),'failed');
 await db.query("delete from public.profiles where id=$1",[other]);
 await db.query("update public.profiles set username='bob' where id=$1",[b]);
 // The sender fixture is disposed after creating each encrypted ticket.
 const wireTickets=[];
 for(const guard of [false,true]){
  const job=await wire(a,b,Date.now()+16500,guard);wireTickets.push(job);
  const x=job.ticket;
  assert.equal(await as(a,ses,()=>rpc('queue',[x.p_id,x.p_sender,x.p_from,x.p_recipient,x.p_to,x.p_due,x.p_sealed])),'waiting');
 }
 await check('select arev_delayed_v1.deliver(20) as sends',[{sends:0}]);
 const lastDue=Math.max(...wireTickets.map(x=>Date.parse(x.ticket.p_due)));
 await new Promise(r=>setTimeout(r,Math.max(0,lastDue-Date.now()+120)));
 await check('select arev_delayed_v1.deliver(20) as sends',[{sends:2}]);
 await check('select arev_delayed_v1.deliver(20) as sends',[{sends:0}]);
 const relay=(await db.query('select msg from public.relay order by id desc limit 2')).rows;
 for(const job of wireTickets){
  const payload=relay.find(r=>r.msg===job.ticket.p_sealed);
  assert(payload);await job.verify(payload.msg);
 }
 console.log('PASS after sender closes: SQL worker waits until due, publishes both opaque wire variants once, and separate receiver decrypts and verifies through the original 1.1.3 protocol');
 const j4=randomUUID();
 await as(a,ses,()=>queue(j4,encrypted));
 await db.query("update arev_delayed_v1.pending set due_at=now()-interval '2 seconds' where id=$1",[j4]);
 await db.query("delete from auth.sessions where id=$1",[ses]);
 await check('select arev_delayed_v1.deliver(20) as sends',[{sends:0}]);
 assert.equal(await as(a,ses,()=>rpc('status',[j4])),'failed');
 await check("select count(*)::int as n from arev_delayed_v1.pending where sealed is not null",[{n:0}]);
 console.log('PASS production-shaped PostgreSQL: opt-in + UUID/session binding; cross-owner reads and cancellation denied; no plaintext; cancel before/after delivery; rollback and retry; no duplicates; username reuse and session revocation fail closed; ciphertext purged after terminal status');
 await db.close();
})().catch(err=>{console.error(err);process.exit(1)});
