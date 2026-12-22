'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const roots=['','android/app/src/main/assets/www/'];
(async()=>{
 for(const root of roots){
  const html=fs.readFileSync(root+'index.html','utf8');
  const start=html.indexOf('let pollT=null,pollP=null,lastPoll=0');
  const end=html.indexOf('async function gotEvent(j,P)',start);
  assert(start>=0&&end>start);
  let time=100000,interval,id=0,calls=[],events=[],retries=0,delayError=false,hold=null;
  const ch={state:'joined',socket:{isConnected:()=>true}};
  const win={__rtCh:ch,__rtT:'room',__rtState:'SUBSCRIBED'};
  const g={window:win,fam:{topic:'room'},me:'a',sinceT:0,famP:null,view:'chat',call:null,pendingCall:null,document:{hidden:false},
   Date:{now:()=>time},NET_IV:x=>x,localStorage:{},Math:Object.assign(Object.create(Math),{random:()=>0}),
   setInterval:f=>{interval=f;return ++id},clearInterval(){},rtStart(){retries++},
   sbGet:async(topic,since)=>{calls.push({topic,since,t:time});if(delayError)throw Error('network');if(hold)await hold;return events.splice(0)},
   gotEvent:async e=>{g.sinceT=Math.max(g.sinceT,e.time)},drawChatList(){}};
  vm.createContext(g);
  vm.runInContext(html.slice(start,end),g);
  const run=src=>vm.runInContext(src,g),settle=async()=>{await new Promise(setImmediate)};
  const step=async seconds=>{for(let j=0;j<seconds;j++){time+=1000;interval();await settle()}};
  run('connectStream()');await settle();
  assert.equal(calls.length,1,'initial catch-up');
  await step(19);assert.equal(calls.length,1,'no idle 1-second relay requests when connected');
  await step(1);assert.equal(calls.length,2,'20-second durable repair');
  await step(280);assert.equal(calls.length,16,'5-minute healthy idle: one initial plus 15 repairs');
  // The handler is the production coalesced Realtime commit wake path.
  const wakeSource=html.slice(html.indexOf('function relayCommitWake('),html.indexOf('function rtStart('));
  g.performance={now:()=>time};g.setTimeout=f=>{f();return ++id};
  vm.runInContext(wakeSource+'\nthis.wake=relayCommitWake(()=>me)',g);
  events.push({time:13});g.wake();await settle();
  assert.equal(calls.length,17,'Realtime commit immediately requests durable data');
  assert.equal(g.sinceT,13,'cursor advanced');
  // Loss of WebSocket automatically restores prompt polling.
  ch.state='errored';await step(3);assert.equal(calls.length,20);
  ch.state='joined';win.__rtState='SUBSCRIBED';await step(1);assert.equal(calls.length,20);
  // Verify the exact subscription handler from production, including stale-channel protection.
  const subStart=html.indexOf('window.__rtCh=ch;window.__rtT=fam.topic;window.__rtState=');
  const subEnd=html.indexOf('window.__arevLinkedCommit=',subStart);
  let subscribe;
  const channel={state:'joined',socket:{isConnected:()=>true},subscribe:fn=>subscribe=fn};
  g.ch=channel;vm.runInContext(html.slice(subStart,subEnd),g);
  events.push({time:14});subscribe('SUBSCRIBED');await settle();
  assert.equal(calls.length,21,'reconnect immediately catches missed events');
  assert.equal(g.sinceT,14);
  win.__rtCh=ch;subscribe('SUBSCRIBED');await settle();
  assert.equal(calls.length,21,'stale channel cannot fetch for a replaced session');
  win.__rtCh=channel;win.__rtState='SUBSCRIBED';
  time+=20000;delayError=true;interval();await settle();assert.equal(calls.length,22);
  delayError=false;await step(1);assert.equal(calls.length,22,'no retry before outage backoff');
  run('pull(true)');await settle();assert.equal(calls.length,22,'realtime wake cannot bypass backoff');
  await step(1);assert.equal(calls.length,23,'HTTP error retries after a bounded pause');
  await step(1);assert.equal(calls.length,23,'success returns to low idle frequency');
  // Background and logout safety.
  g.document.hidden=true;await step(43);assert.equal(calls.length,23);
  await step(1);assert.equal(calls.length,24,'background repair every 45 seconds');
  g.me=null;await step(60);assert.equal(calls.length,24,'signed-out client does not poll');
  assert.match(html,/setInterval\(\(\)=>\{if\(\(call\|\|pendingCall\|\|cs\)&&!polling\)pull\(\)\},400\)/,'active call recovery untouched');
  assert.doesNotMatch(html,/setInterval\(\(\)=>pull\(\),NET_IV\(3000\)\)/);
  assert.match(html,/adminRefreshChannel\.subscribe\(status=>\{adminRefreshStatus=status;if\(status==='SUBSCRIBED'\)adHint\(\)\}/);
  // Generic event: verify it is published only after the durable commit.
  const pub=html.slice(html.indexOf('async function pub(o)'),html.indexOf('// Use the original encrypted frame'));
  const order=[];let finish;
  const ctx=vm.createContext({me:'a',fam:{topic:'room'},chatGuardTypes:new Set(),guardWrap:async x=>x,seal:async x=>JSON.stringify(x),
   sbPost:async()=>{order.push('db');return new Promise(r=>finish=r)},window:{__rtMsg:()=>order.push('rt')}});
  vm.runInContext(pub,ctx);
  const promise=vm.runInContext("pub({t:'edit',to:'b',id:'x'})",ctx);await settle();
  assert.deepEqual(order,['db']);finish();await promise;assert.deepEqual(order,['db','rt']);
 }
 console.log('PASS realtime first: 300 s idle = 16 relay polls; commit wake; reconnect; failures; background; logout; both clients');
})().catch(e=>{console.error(e);process.exitCode=1});
