#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
ROOT="$HOME/arevchat-server"
cd "$ROOT"
for f in server.cjs auth.cjs health-proxy.cjs v6.cjs arevchat.db; do
  test -f "$f" || { echo "STOP: missing $f. No changes."; exit 1; }
done
for session in arevchat arev-health; do
  tmux has-session -t "$session" 2>/dev/null || { echo "STOP: missing tmux session $session. No changes."; exit 1; }
done
STAGE=$(mktemp -d "$ROOT/.arev-session.XXXXXX")
BACKUP="$ROOT/backup-persistent-session-$(date +%Y%m%d-%H%M%S)-$$"
changed=0
success=0
files=(server.cjs auth.cjs health-proxy.cjs persistent-session.cjs)
restart(){
  for name in arevchat arev-health; do
    tmux kill-session -t "$name" 2>/dev/null || true
  done
  tmux new-session -d -s arevchat -c "$ROOT" 'node server.cjs >> server.log 2>&1'
  tmux new-session -d -s arev-health -c "$ROOT" 'node health-proxy.cjs >> proxy.log 2>&1'
}
cleanup(){
  rc=$?
  if [ "$changed" = 1 ] && [ "$success" != 1 ]; then
    echo 'Update failed. Restoring previous server code; database retained.'
    for f in "${files[@]}"; do
      if [ -f "$BACKUP/$f" ]; then cp -p "$BACKUP/$f" "$ROOT/$f"; else rm -f "$ROOT/$f"; fi
    done
    restart || true
  fi
  rm -rf "$STAGE"
  exit "$rc"
}
trap cleanup EXIT
cat > "$STAGE/persistent-session.cjs" <<'AREV_MODULE'
MODULE_PLACEHOLDER
AREV_MODULE
node - "$STAGE" <<'AREV_PATCH'
const fs=require('node:fs'),path=require('node:path'),stage=process.argv[2];
let s=fs.readFileSync('server.cjs','utf8'),auth=fs.readFileSync('auth.cjs','utf8'),proxy=fs.readFileSync('health-proxy.cjs','utf8');
if(!auth.includes('arevchat-api')||!auth.includes('HS256')||!auth.includes('JWT_SECRET'))throw Error('Unsupported auth configuration; no live changes.');
const ttl=[...auth.matchAll(/\bexpiresIn\s*:\s*(['"])([^'"]+)\1/g)];
if(ttl.length!==1||!['1h','30d'].includes(ttl[0][2]))throw Error('Unsupported access-token lifetime; no live changes.');
auth=auth.replace(ttl[0][0],"expiresIn: '1h'");
const hook=/const\s+requireUser\s*=\s*require\(['"]\.\/auth\.cjs['"]\)\s*\(\s*app\s*,\s*db\s*\)\s*;/;
const v6=/require\(['"]\.\/v6\.cjs['"]\)\.installV6\(\s*app\s*,\s*db\s*,\s*requireUser\s*\)\s*;/;
if(!hook.test(s)||!v6.test(s)||!s.includes('originalPort:1'))throw Error('Unsupported current Vivo server; no live changes.');
if(!s.includes('arevPersistentSessions.guardAccess')){
 s=s.replace(hook,m=>"const arevPersistentSessions=require('./persistent-session.cjs').create(db);app.use(arevPersistentSessions.guardAccess);"+m);
 s=s.replace(v6,m=>m+"arevPersistentSessions.install(app,requireUser);");
}
if(!s.includes('persistentSessions:true'))s=s.replace('originalPort:1','originalPort:1,persistentSessions:true');
if(!s.includes('arevPersistentSessions.install(app,requireUser)'))throw Error('Incomplete persistent-session installation.');
const paths=['/v6/session/start','/v6/session/renew','/v6/session/end'];
if(!paths.every(p=>proxy.includes('"'+p+'"'))){
 if(paths.some(p=>proxy.includes(p))||!proxy.includes('const routes={'))throw Error('Unsupported proxy routes; no live changes.');
 proxy=proxy.replace('const routes={','const routes={'+paths.map(p=>JSON.stringify(p)+':["POST"]').join(',')+',');
}
for(const [f,data] of Object.entries({'server.cjs':s,'auth.cjs':auth,'health-proxy.cjs':proxy}))fs.writeFileSync(path.join(stage,f),data);
AREV_PATCH
for f in "${files[@]}"; do node --check "$STAGE/$f"; done
node -e 'require("jsonwebtoken");console.log("JWT dependency OK")'
mkdir -p "$BACKUP"
for f in "${files[@]}"; do if [ -f "$f" ]; then cp -p "$f" "$BACKUP/$f"; fi; done
changed=1
for f in "${files[@]}"; do cp "$STAGE/$f" "$ROOT/$f"; done
restart
for i in 1 2 3 4 5 6 7 8; do
  if curl -fsS --max-time 2 http://127.0.0.1:3000/health | grep -q '"persistentSessions":true' &&
     curl -fsS --max-time 2 http://127.0.0.1:3001/health | grep -q '"persistentSessions":true'; then
    status=$(curl -sS --max-time 3 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:3001/v6/session/start || true)
    if [ "$status" = 401 ] || [ "$status" = 403 ]; then
      success=1
      echo 'SUCCESS: persistent, revocable sessions enabled. Access JWT stays 1 hour; renewal is automatic. Database and Serveo preserved.'
      exit 0
    fi
  fi
  sleep 1
done
echo 'Local health/session validation failed.'
exit 1
