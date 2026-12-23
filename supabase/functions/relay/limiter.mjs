// Per warm edge worker. No synchronous waits, DB calls or unbounded state.
// Separate budgets reserve capacity for durable messages and call signalling.
const budgets = [
  {total:16, read:10, bulk:4, ip:[24,18,8], burst:[48,36,16]},
  {total:12, read:6, bulk:2, ip:[16,10,4], burst:[32,20,8]},
  {total:8, read:4, bulk:1, ip:[10,5,2], burst:[20,10,4]},
  {total:4, read:2, bulk:1, ip:[6,3,1], burst:[12,6,2]},
];
const lanes = {write:0, read:1, bulk:2};
export function laneFor(body) {
  if(body.action==='get')return body.topic.startsWith('fc_')?'bulk':'read';
  return body.rows.every(r=>r.topic.startsWith('fc_'))?'bulk':'write';
}
export function createLimiter(now=()=>performance.now()){
  const clients=new Map(), active=[0,0,0];
  const overflow={buckets:[null,null,null],active:[0,0,0],seen:0};
  let level=0, slow=0, good=0, changed=now(), lastFinish=now();
  function lower(t){level=Math.max(0,level-1);changed=t;slow=good=0}
  function raise(t){if(t-changed>=1000||level===0){level=Math.min(3,level+1);changed=t;slow=good=0}}
  function getClient(key,t){
    // If the gateway has no client IP, rely on worker-wide admission instead.
    if(!key)return null;
    let c=clients.get(key);
    if(!c){
      if(clients.size>=4096){
        for(const [k,v] of clients){if(t-v.seen>120000&&!v.active.some(Boolean)){clients.delete(k);break}}
        if(clients.size>=4096)return overflow;
      }
      c={buckets:[null,null,null],active:[0,0,0],seen:t};clients.set(key,c);
    }
    c.seen=t;return c;
  }
  function admit(lane,key){
    const t=now(),i=lanes[lane];
    if(i===undefined)throw new Error('invalid lane');
    if(level>0&&t-lastFinish>=12000&&!active.some(Boolean)&&t-changed>=12000)lower(t);
    const b=budgets[level], total=active.reduce((a,v)=>a+v,0);
    const reject=(scope='lane')=>({ok:false,scope,retryAfter:level>=2?2:1,level});
    // A media-heavy client never occupies all available slots.
    if(total>=b.total)return reject('global');
    if(i!==0&&(active[1]+active[2]>=b.total-2||active[i]>=b[lane]))return reject();
    const c=getClient(key,t);
    if(c){
      const maxClient=i===0?Math.max(3,Math.floor(b.total/2)):i===1?Math.max(2,Math.ceil(b.read/2)):Math.max(1,Math.ceil(b.bulk/2));
      if(c.active[i]>=maxClient)return reject();
      let bucket=c.buckets[i];
      if(!bucket)bucket=c.buckets[i]={tokens:b.burst[i],at:t};
      bucket.tokens=Math.min(b.burst[i],bucket.tokens+Math.max(0,t-bucket.at)*b.ip[i]/1000);
      bucket.at=t;
      if(bucket.tokens<1)return reject();
      bucket.tokens--;c.active[i]++;
    }
    active[i]++;
    let finished=false;
    return {ok:true,level,finish(status){
      if(finished)return;finished=true;
      active[i]--;if(c)c.active[i]--;
      const end=now(),duration=end-t;lastFinish=end;
      // Back off promptly on database failures, or sustained slow normal requests.
      // Media can naturally take longer and must not by itself throttle text traffic.
      const bad=status===429||status>=500||(i!==2&&duration>900);
      if(bad){good=0;slow++;if(status===429||status>=500||slow>=3)raise(end)}
      else if(status>=200&&status<300&&(i===2?duration<1800:duration<450)){
        slow=Math.max(0,slow-1);good++;
        if(level>0&&good>=6&&end-changed>=4000)lower(end);
      }else{good=0;slow=Math.max(0,slow-1)}
    }};
  }
  return {admit,state:()=>({level,active:[...active],clients:clients.size})};
}
