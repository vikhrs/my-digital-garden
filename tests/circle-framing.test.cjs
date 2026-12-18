const {readFileSync}=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const s=readFileSync(process.argv[2]||'index.html','utf8');
for(const m of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!m[1].includes('src=')&&!m[1].includes('json')&&m[2].trim())new vm.Script(m[2]);}
const code=s.slice(s.indexOf('function drawCircleFrame'),s.indexOf('async function circleStart0'));
const f=vm.runInNewContext(code+';drawCircleFrame');
function draw(videoWidth,videoHeight,z,mir){const v={videoWidth,videoHeight},transforms=[],fills=[];let d;
 f({setTransform:(...a)=>transforms.push(a),fillRect:(...a)=>fills.push(a),drawImage:(vid,...values)=>{assert.equal(vid,v);d=values}},v,720,z,mir);
 assert.equal(d[2]/d[3],videoWidth/videoHeight);
 assert.deepEqual(transforms[0],[1,0,0,1,0,0]);if(mir)assert.deepEqual(transforms[1],[-1,0,0,1,720,0]);else assert.equal(transforms.length,1);
 return {d,fills}
}
assert.deepEqual(draw(1280,720,1,true),{d:[0,157.5,720,405],fills:[[0,0,720,720]]});
assert.deepEqual(draw(720,1280,1,false),{d:[157.5,0,405,720],fills:[[0,0,720,720]]});
assert.deepEqual(draw(720,720,1,true),{d:[0,0,720,720],fills:[]});
assert.deepEqual(draw(1280,720,2,true),{d:[-360,-45,1440,810],fills:[]});
assert.deepEqual(draw(1280,720,.5,true),draw(1280,720,1,true));
const sub=s.slice(s.indexOf('async function circleStart0'),s.indexOf('let schedCaptureEpoch'));
assert.match(sub,/out=new MediaStream\(\[\.\.\.cv\.captureStream/);
assert.match(sub,/prevEl\.srcObject=new MediaStream\(out\.getVideoTracks\(\)\)/);
console.log('PASS geometry fixture landscape, portrait, square, mirror, zoom; preview/output track shared; inline syntax');
