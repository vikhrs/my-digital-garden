#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
ROOT="$HOME/arevchat-server"
cd "$ROOT"
for f in server.cjs auth.cjs messenger.cjs health-proxy.cjs v6.cjs arevchat.db; do
  test -f "$f" || { echo "Missing $f: install on the existing Vivo server."; exit 1; }
done
for cmd in node tmux curl tar base64; do command -v "$cmd" >/dev/null || { echo "Missing command: $cmd"; exit 1; }; done
STAGE=$(mktemp -d "$ROOT/.arev-restore.XXXXXX")
BACKUP="$ROOT/backup-arev-original-$(date +%Y%m%d-%H%M%S)"
changed=0
success=0
restart(){
  for name in arevchat arev-health; do if tmux has-session -t "$name" 2>/dev/null; then tmux kill-session -t "$name"; fi; done
  tmux new-session -d -s arevchat -c "$ROOT" 'node server.cjs >> server.log 2>&1'
  tmux new-session -d -s arev-health -c "$ROOT" 'node health-proxy.cjs >> proxy.log 2>&1'
}
files=(v6.cjs account.cjs admin.cjs devices.cjs gifts.cjs gift-catalog.json gift-variants.json favorites.cjs organizations.cjs report-evidence.cjs stories.cjs messenger.cjs health-proxy.cjs)
cleanup(){
  rc=$?
  if [ "$changed" = 1 ] && [ "$success" != 1 ]; then
    echo "Update failed. Restoring previous server sources; existing database retained."
    for f in server.cjs "${files[@]}"; do
      if [ -f "$BACKUP/$f" ]; then cp -p "$BACKUP/$f" "$ROOT/$f"; else rm -f "$ROOT/$f"; fi
    done
    if [ -f "$STAGE/admin.json" ]; then rm -f "$ROOT/vivo-admin.json"; fi
    restart || true
  fi
  rm -rf "$STAGE"
  exit "$rc"
}
trap cleanup EXIT
# PAYLOAD_PLACEHOLDER
node - "$STAGE/payload.tgz" "PAYLOAD_SHA" <<'AREV_VERIFY'
const fs=require('node:fs'),crypto=require('node:crypto');
const [file,expected]=process.argv.slice(2);
if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==expected)throw Error('Integrity check failed. No live changes.');
AREV_VERIFY
tar -xzf "$STAGE/payload.tgz" -C "$STAGE"
for f in "$STAGE/server/"*.cjs; do node --check "$f"; done
for s in vivo-contract-v6 vivo-original-reward-cycle vivo-original-admin-adjust; do node "$STAGE/tests/$s.cjs"; done
# Patch the exact previous installation only. No credentials, account records, media or existing database are overwritten.
node - "$STAGE/server.cjs" <<'AREV_PATCH'
const fs=require('node:fs');let s=fs.readFileSync('server.cjs','utf8');
const prev='apiVersion:3,authModes:true,messengerVersion:6,restoredFeatures:1',next=prev+',originalPort:1';
if(!s.includes(prev))throw Error('Unsupported server release; expected restored Vivo API 6.');
if(!s.includes(next))s=s.replace(prev,next);
const before="['/messages/media/chunk','/v6/media/chunk','/v6/device/link/archive/chunk','/v6/stories/chunk'].includes(req.path)";
const after="['/messages/media/chunk','/v6/media/chunk','/v6/device/link/archive/chunk','/v6/stories/chunk','/v6/favorites/media/chunk','/v6/verification/chunk'].includes(req.path)";
if(!s.includes(before)&&!s.includes(after)&&!s.includes(after.replace("'/v6/verification/chunk']", "'/v6/verification/chunk','/v6/profile/details','/v6/profile/extra','/v6/stories/create']")))throw Error('Unexpected JSON parser; no live changes.');
s=s.replace(before,after);
const profileMedia=after.replace("'/v6/verification/chunk']", "'/v6/verification/chunk','/v6/profile/details','/v6/profile/extra','/v6/stories/create']");
if(!s.includes(after)&&!s.includes(profileMedia))throw Error('Missing media parser configuration.');
s=s.replace(after,profileMedia);
const rate="app.use(['/profile','/profiles','/messages','/v6'],rateLimit({windowMs:60000,limit:300}));";
const nextRate="app.use(['/profile','/profiles','/messages'],rateLimit({windowMs:60000,limit:300}));app.use('/v6',rateLimit({windowMs:60000,limit:1200}));";
if(!s.includes(rate)&&!s.includes(nextRate))throw Error('Unexpected v6 rate limiter; no live changes.');
s=s.replace(rate,nextRate);
if(!s.includes("require('./v6.cjs').installV6(app,db,requireUser)"))throw Error('Missing installed v6 server hook.');
fs.writeFileSync(process.argv[2],s);
AREV_PATCH
node --check "$STAGE/server.cjs"
mkdir -p "$BACKUP"
for f in server.cjs "${files[@]}"; do if [ -f "$f" ]; then cp -p "$f" "$BACKUP/"; fi; done
# SQLite online backup remains on the Vivo device; no database data leaves it.
node - "$BACKUP/arevchat.db" <<'AREV_DB_BACKUP'
(async()=>{const {DatabaseSync,backup}=require('node:sqlite');const db=new DatabaseSync('arevchat.db',{readOnly:true});try{await backup(db,process.argv[2]);}finally{db.close();}})().catch(e=>{console.error('Database backup failed:',e.message);process.exit(1)});
AREV_DB_BACKUP
chmod 600 "$BACKUP/arevchat.db"
if [ ! -f vivo-admin.json ]; then
 printf '\nAdmin Google email (already registered in ArevChat, or Enter to skip): '
 read -r ADMIN_EMAIL || ADMIN_EMAIL=''
 if [ -n "$ADMIN_EMAIL" ]; then
  node - "$ADMIN_EMAIL" "$STAGE/admin.json" <<'AREV_ADMIN'
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs');const db=new DatabaseSync('arevchat.db',{readOnly:true});try{const rows=db.prepare('SELECT google_id FROM users WHERE lower(email)=lower(?)').all(process.argv[2].trim());if(rows.length!==1){console.error('Admin account not found or ambiguous. Admin remains disabled.');process.exitCode=0}else{fs.writeFileSync(process.argv[3],JSON.stringify({googleSub:rows[0].google_id}),{mode:0o600});console.log('Verified local admin account configured.')}}finally{db.close()}
AREV_ADMIN
 fi
fi
changed=1
for f in "${files[@]}"; do cp "$STAGE/server/$f" "$ROOT/$f"; done
cp "$STAGE/server.cjs" "$ROOT/server.cjs"
if [ -f "$STAGE/admin.json" ]; then cp "$STAGE/admin.json" "$ROOT/vivo-admin.json"; chmod 600 "$ROOT/vivo-admin.json"; fi
restart
for i in 1 2 3 4 5 6; do
  sleep 2
  health=$(curl -fsS --max-time 3 http://127.0.0.1:3001/health || true)
  if printf '%s' "$health" | grep -q '"originalPort":1'; then
    good=1
    for route in '/v6/favorites/list POST' '/v6/favorites/media/chunk POST' '/v6/gifts/games GET' '/v6/verification/state GET' '/v6/organizations/mine GET' '/v6/profile/rename POST' '/v6/messages/send-now POST' '/v6/gifts/events POST' '/v6/report/key GET' '/v6/report/chunk POST' '/v6/admin/report/evidence POST' '/v6/admin/user/details POST' '/v6/admin/user/adjust POST'; do
      set -- $route
      code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 -X OPTIONS -H 'Origin: https://web.arevchat.com' -H "Access-Control-Request-Method: $2" -H 'Access-Control-Request-Headers: authorization,content-type,x-arev-device' "http://127.0.0.1:3001$1" || true)
      if [ "$code" != 204 ]; then good=0; break; fi
      code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 -X "$2" -H 'Content-Type: application/json' "http://127.0.0.1:3001$1" || true)
      if [ "$code" != 401 ] && [ "$code" != 403 ]; then good=0; break; fi
    done
    if [ "$good" = 1 ]; then
      success=1
      echo "SUCCESS: original ArevChat API updated. Database and existing accounts preserved."
      printf '%s\n' "$health"
      exit 0
    fi
  fi
done
echo "Unable to verify restored server: see server.log and proxy.log."
exit 1
