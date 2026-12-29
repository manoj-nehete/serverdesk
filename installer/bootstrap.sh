#!/usr/bin/env bash
set -euo pipefail

LOG_FILE="/var/log/serverdesk-bootstrap.log"
CONFIG_DIR="/etc/serverdesk"
DATA_DIR="/var/lib/serverdesk"
INSTALL_DIR="/opt/serverdesk"
ENV_FILE="${CONFIG_DIR}/serverdesk.env"
REPO_SOURCE_DIR="${SERVERDESK_REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

mkdir -p "$(dirname "${LOG_FILE}")"
exec > >(tee -a "${LOG_FILE}") 2>&1

ok()   { echo -e "  [OK]   $*"; }
warn() { echo -e "  [WARN] $*"; }
fail() { echo -e "  [FAIL] $*" >&2; }

retry_cmd() {
  local max_attempts="$1"
  local desc="$2"
  shift 2
  local attempt=1
  while true; do
    if "$@"; then
      ok "${desc}"
      return 0
    fi
    if [[ "${attempt}" -ge "${max_attempts}" ]]; then
      fail "${desc} failed after ${max_attempts} attempts."
      return 1
    fi
    warn "${desc} failed (attempt ${attempt}/${max_attempts}). Retrying in 5s..."
    sleep 5
    attempt=$((attempt + 1))
  done
}

echo ""
echo "================================================================="
echo " ServerDesk Automatic Installer"
echo "================================================================="

# 1. Preflight OS & Hardware Checks
if [[ "${EUID}" -ne 0 ]]; then
  fail "Please run this installer as root or with sudo."
  exit 1
fi

ARCH="$(uname -m)"
if [[ "${ARCH}" != "x86_64" ]]; then
  fail "Unsupported CPU architecture: ${ARCH}. Please reinstall with Ubuntu Server 24.04 or 26.04 LTS (x86_64)."
  exit 1
fi

if [[ ! -f /etc/os-release ]]; then
  fail "Cannot detect OS (/etc/os-release missing). Please reinstall with Ubuntu Server 24.04 or 26.04 LTS."
  exit 1
fi

# shellcheck disable=SC1091
source /etc/os-release
if [[ "${ID:-}" != "ubuntu" ]] || [[ ! "${VERSION_ID:-}" =~ ^(24\.04|26\.04)$ ]]; then
  fail "Incompatible OS: ${PRETTY_NAME:-Unknown}."
  fail "Please reinstall your server with Ubuntu Server 24.04 LTS or 26.04 LTS (x86_64) and re-run this script."
  exit 1
fi
ok "OS verified: ${PRETTY_NAME} (${ARCH})"

AVAIL_KB=$(df -k / | awk 'NR==2 {print $4}')
if [[ "${AVAIL_KB}" -lt 5242880 ]]; then
  fail "At least 5 GB free disk space is required (found $((AVAIL_KB / 1024)) MB)."
  exit 1
fi
ok "Disk space verified ($((AVAIL_KB / 1024 / 1024)) GB free)"

MEM_KB=$(awk '/MemTotal/ {print $2}' /proc/meminfo)
if [[ "${MEM_KB}" -lt 900000 ]]; then
  fail "At least 1 GB RAM is required (found $((MEM_KB / 1024)) MB)."
  exit 1
fi
ok "Memory verified ($((MEM_KB / 1024)) MB RAM)"

# 2. Install Essential Components with Automatic Retries
echo ""
echo "-> Installing essential server components..."
export DEBIAN_FRONTEND=noninteractive

retry_cmd 3 "Update apt package index" apt-get update -y
retry_cmd 3 "Install base tools, PostgreSQL & nftables" \
  apt-get install -y ca-certificates curl gnupg lsb-release git nftables postgresql postgresql-contrib rsync

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
  retry_cmd 3 "Configure Node.js 22 repository" bash -c "curl -fsSL https://deb.nodesource.com/setup_22.x | bash -"
  retry_cmd 3 "Install Node.js 22" apt-get install -y nodejs
else
  ok "Node.js already installed ($(node -v))"
fi

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  retry_cmd 3 "Download Docker GPG key" curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  retry_cmd 3 "Update apt for Docker" apt-get update -y
  retry_cmd 3 "Install Docker Engine" apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin
else
  ok "Docker Engine already installed"
fi
systemctl enable --now docker
systemctl is-active --quiet docker && ok "Docker daemon is healthy" || { fail "Docker daemon failed to start"; exit 1; }

if ! command -v caddy >/dev/null 2>&1; then
  retry_cmd 3 "Install Caddy dependencies" apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  retry_cmd 3 "Download Caddy GPG key" bash -c "curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  retry_cmd 3 "Update apt for Caddy" apt-get update -y
  retry_cmd 3 "Install Caddy" apt-get install -y caddy
else
  ok "Caddy already installed"
fi

systemctl enable --now postgresql
systemctl is-active --quiet postgresql && ok "PostgreSQL is healthy" || { fail "PostgreSQL failed to start"; exit 1; }

# 3. Configure ServerDesk User, Secrets & Database
echo ""
echo "-> Configuring ServerDesk control plane..."

if ! id -u serverdesk-api >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin serverdesk-api
  ok "Created unprivileged user: serverdesk-api"
fi

mkdir -p "${CONFIG_DIR}" "${DATA_DIR}" "${INSTALL_DIR}"
chmod 750 "${CONFIG_DIR}"

if [[ ! -f "${ENV_FILE}" ]]; then
  MASTER_KEY="$(openssl rand -hex 32)"
  SESSION_SECRET="$(openssl rand -hex 32)"
  DB_PASS="$(openssl rand -hex 24)"

  sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='serverdesk'" | grep -q 1 || \
    sudo -u postgres psql -c "CREATE USER serverdesk WITH PASSWORD '${DB_PASS}';"
  sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='serverdesk'" | grep -q 1 || \
    sudo -u postgres psql -c "CREATE DATABASE serverdesk OWNER serverdesk;"

  cat > "${ENV_FILE}" <<EOF
NODE_ENV=production
PORT=3100
HOST=127.0.0.1
DATABASE_URL=postgres://serverdesk:${DB_PASS}@127.0.0.1:5432/serverdesk
SERVERDESK_MASTER_KEY=${MASTER_KEY}
SERVERDESK_SESSION_SECRET=${SESSION_SECRET}
CADDY_ADMIN_URL=http://127.0.0.1:2019
SERVERDESK_DATA_DIR=${DATA_DIR}
MAX_RETAINED_RELEASES=5
MIN_FREE_DISK_GB=2
DRAIN_DELAY_MS=2000
EOF
  chown root:serverdesk-api "${ENV_FILE}"
  chmod 640 "${ENV_FILE}"
  ok "Generated control-plane secrets and PostgreSQL database"
else
  ok "Preserved existing ${ENV_FILE}"
fi

# 4. Sync, Build & Migrate ServerDesk
if [[ "${REPO_SOURCE_DIR}" != "${INSTALL_DIR}" ]]; then
  rsync -a --delete --exclude node_modules --exclude .git --exclude demo-panel "${REPO_SOURCE_DIR}/" "${INSTALL_DIR}/"
fi
cd "${INSTALL_DIR}"
retry_cmd 2 "Install ServerDesk dependencies" npm ci
npm run build
ok "Built ServerDesk API, Worker, and Web UI"

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

npm run migrate --workspace=@serverdesk/api
ok "Applied PostgreSQL migrations"

# 5. Apply Firewall Isolation, Caddy & Systemd Units
nft -f "${INSTALL_DIR}/installer/nftables-isolation.conf"
cp "${INSTALL_DIR}/installer/nftables-isolation.conf" /etc/nftables.d/serverdesk.conf 2>/dev/null || true
ok "Applied tenant network isolation (nftables)"

if command -v ufw >/dev/null 2>&1; then
  for port in 22 80 443 2083 2087 2096 8443; do
    ufw allow "${port}/tcp" >/dev/null 2>&1 || true
  done
  ok "Configured UFW rules for custom HTTPS ports (2087, 2083, 2096, 8443)"
fi

cp "${INSTALL_DIR}/installer/Caddyfile.bootstrap.json" /etc/caddy/caddy.json
systemctl enable --now caddy
curl -sf http://127.0.0.1:2019/load -H "Content-Type: application/json" -d @"${INSTALL_DIR}/installer/Caddyfile.bootstrap.json" >/dev/null || systemctl restart caddy
ok "Caddy reverse proxy & automatic HTTPS ready"

cp "${INSTALL_DIR}/installer/systemd/serverdesk-api.service" /etc/systemd/system/
cp "${INSTALL_DIR}/installer/systemd/serverdesk-worker.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now serverdesk-api serverdesk-worker

# Start self-hosted pgAdmin 4 (free open-source PostgreSQL GUI) on loopback behind Caddy /pgadmin
if ! docker ps -a --format '{{.Names}}' | grep -q '^serverdesk-pgadmin$'; then
  PGADMIN_PASS="$(openssl rand -hex 16)"
  cat > "${CONFIG_DIR}/pgadmin-servers.json" <<EOF
{
  "Servers": {
    "1": {
      "Name": "ServerDesk PostgreSQL",
      "Group": "Servers",
      "Host": "host.docker.internal",
      "Port": 5432,
      "MaintenanceDB": "postgres",
      "Username": "serverdesk",
      "SSLMode": "prefer"
    }
  }
}
EOF
  docker run -d \
    --name serverdesk-pgadmin \
    --restart unless-stopped \
    --add-host=host.docker.internal:host-gateway \
    -p 127.0.0.1:5050:80 \
    -e "PGADMIN_DEFAULT_EMAIL=admin@serverdesk.local" \
    -e "PGADMIN_DEFAULT_PASSWORD=${PGADMIN_PASS}" \
    -e "SCRIPT_NAME=/pgadmin" \
    -v "${CONFIG_DIR}/pgadmin-servers.json:/pgadmin4/servers.json:ro" \
    dpage/pgadmin4:latest >/dev/null && ok "Started pgAdmin 4 GUI (/pgadmin)" || warn "pgAdmin 4 container skipped (can be started later)"
fi

sleep 2
curl -sf http://127.0.0.1:3100/api/health >/dev/null && ok "serverdesk-api is healthy" || { fail "serverdesk-api health check failed"; exit 1; }
systemctl is-active --quiet serverdesk-worker && ok "serverdesk-worker is healthy" || { fail "serverdesk-worker failed to start"; exit 1; }

# 6. Issue One-Time Setup Token & Print Final URL
SETUP_TOKEN="$(openssl rand -base64 24 | tr '+/' '-_' | tr -d '=')"
TOKEN_HASH="$(printf '%s' "${SETUP_TOKEN}" | sha256sum | awk '{print $1}')"
psql "${DATABASE_URL}" -c \
  "UPDATE panel_settings SET setup_token_hash='${TOKEN_HASH}', setup_token_expires_at=NOW() + INTERVAL '30 minutes' WHERE id=1 AND setup_completed=FALSE;" >/dev/null

PUBLIC_IP="$(curl -4 -sf https://ifconfig.me || hostname -I | awk '{print $1}')"

echo ""
echo "================================================================="
echo " ServerDesk Installation Complete!"
echo "================================================================="
echo " Setup Wizard URL    : http://${PUBLIC_IP}"
echo " Root & Reseller URL : https://${PUBLIC_IP}:2087"
echo " User Login URL      : https://${PUBLIC_IP}:2083"
echo " Roundcube Webmail   : https://${PUBLIC_IP}:2096"
echo " pgAdmin 4 GUI       : https://${PUBLIC_IP}:8443"
echo " SSH Tunnel (Alt)    : ssh -L 3100:127.0.0.1:3100 root@${PUBLIC_IP}"
echo " One-Time Setup Token: ${SETUP_TOKEN}"
echo " (Expires in 30 minutes. Complete Root Admin & 2FA setup in browser.)"
echo "================================================================="
