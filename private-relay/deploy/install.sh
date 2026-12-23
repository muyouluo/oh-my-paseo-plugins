#!/bin/bash
# For an existing single-owner Paseo nginx site on Ubuntu only.
set -euo pipefail
cd "$(dirname "$0")"
site=/etc/nginx/sites-available/agent-tunnel
: "${OMP_RELAY_HOST:?Set the relay DNS name}" "${OMP_RELAY_SITE_SHA256:?Set the approved original site digest}"
[[ "$OMP_RELAY_HOST" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$ ]]
[[ "$OMP_RELAY_SITE_SHA256" =~ ^[a-f0-9]{64}$ ]]
[ -f "$site" ] && [ ! -L "$site" ] || exit 1
[ "$(sha256sum "$site" | cut -d' ' -f1)" = "$OMP_RELAY_SITE_SHA256" ]
! ss -ltnH | grep -q ':4319 ' || exit 1
curl -fsS --max-time 5 http://127.0.0.1:4318/ready | grep -q ready
(cd .. && python3 -B -m unittest discover -s tests -t . -p test_gateway.py -q)
backup=/var/backups/umbra/members-$(date -u +%Y%m%d-%H%M%S)
install -d -m700 "$backup"
cp -p "$site" "$backup/agent-tunnel"
echo "Backup $backup"
if ! id -u omp-relay >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/omp-relay --no-create-home --shell /usr/sbin/nologin omp-relay
fi
install -d -m755 /opt/omp-relay
install -m644 ../gateway/gateway.py /opt/omp-relay/gateway.py
install -m644 omp-relay.service /etc/systemd/system/omp-relay.service
python3 - "$site" <<'PY'
import re,sys,os
from pathlib import Path
site=Path(sys.argv[1])
old=site.read_text()
owner,=re.findall(r'serverId=(srv_[\w-]{12})&role',old)
with os.fdopen(os.open('/etc/omp-relay.env',os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600),'w') as out:
    out.write('OWNER_ID='+owner+'\n')
assert old.count('return 403;')==1 and old.count('location = /ws {')==1
body=old.replace('return 403;', 'return 418;').replace('location = /ws {',
    Path('members.nginx').read_text().strip()+'\n\n    location = /ws {\n        error_page 418 = @omp_members;')
Path(str(site)+'.pending').write_text('limit_req_zone $binary_remote_addr zone=omp_join:1m rate=12r/m;\n'
  'limit_req_zone $binary_remote_addr zone=omp_ws:1m rate=20r/s;\n'+body)
PY
rollback(){
  trap - ERR
  cp -p "$backup/agent-tunnel" "$site"
  nginx -t && systemctl reload nginx
  systemctl disable --now omp-relay
  exit 1
}
trap rollback ERR
systemctl daemon-reload
systemctl enable --now omp-relay
sleep 2
systemctl is-active --quiet omp-relay
mv -T "$site.pending" "$site"
nginx -t
systemctl reload nginx
sleep 2
code(){ curl -sS --max-time 6 -o /dev/null -w "%{http_code}" --resolve "$OMP_RELAY_HOST:443:127.0.0.1" --http1.1 "https://$OMP_RELAY_HOST$1"; }
source /etc/omp-relay.env
test "$(code /)" = 404
test "$(code /ws)" = 403
test "$(code "/ws?serverId=$OWNER_ID&role=client&v=2")" = 426
test "$(code /omp-relay/v1/check)" = 403
runuser -u omp-relay -- python3 -IB /opt/omp-relay/gateway.py list
trap - ERR
echo "Gateway ready"
