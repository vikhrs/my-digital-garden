from pathlib import Path
import base64, hashlib, io, tarfile
root=Path(__file__).resolve().parents[1]
server=('v6.cjs account.cjs admin.cjs devices.cjs gifts.cjs gift-catalog.json gift-variants.json favorites.cjs organizations.cjs report-evidence.cjs stories.cjs messenger.cjs health-proxy.cjs').split()
tests=['vivo-contract-v6.cjs','vivo-original-reward-cycle.cjs','vivo-original-admin-adjust.cjs']
buf=io.BytesIO()
with tarfile.open(fileobj=buf,mode='w:gz') as t:
    for folder,names in [('server',server),('tests',tests)]:
        for name in names:
            t.add(root/folder/name,arcname=f'{folder}/{name}')
payload=buf.getvalue()
body=(root/'server-tools/install-body.sh').read_text()
encoded=base64.b64encode(payload).decode()
lines='\n'.join(encoded[i:i+100] for i in range(0,len(encoded),100))
body=body.replace('# PAYLOAD_PLACEHOLDER','base64 -d > "$STAGE/payload.tgz" <<\'AREV_PAYLOAD\'\n'+lines+'\nAREV_PAYLOAD')
body=body.replace('PAYLOAD_SHA',hashlib.sha256(payload).hexdigest())
out=root/'server-tools/ArevChat-Server-Update.sh';out.write_text(body);out.chmod(0o700)
print(f'Built local installer: {out.stat().st_size} bytes')
