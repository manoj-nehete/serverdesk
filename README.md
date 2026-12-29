# ServerDesk (Community Edition)

> **Self-hosted control panel for JavaScript applications, databases, email, and multi-account hosting on Ubuntu servers you control.**

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
[![OS](https://img.shields.io/badge/Ubuntu-24.04%20%7C%2026.04%20LTS%20(x86__64)-E95420.svg)](#pre-install-guide)
[![Pro](https://img.shields.io/badge/ServerDesk-Pro%20%26%20Reseller-D92B2B.svg)](https://serverdesk.6t9.net/pro)

**ServerDesk** turns a clean Ubuntu VPS or dedicated server into a complete, monospace control plane. Deploy React, Node.js, Express, Next.js, and Docker applications with automatic Let's Encrypt HTTPS, PostgreSQL + pgAdmin 4, Roundcube webmail, file management, and automated backups—without vendor lock-in.

---

## Control Panel Screenshots

### Overview Dashboard (Light Mode)
![ServerDesk Overview Dashboard Light Mode](apps/site/public/screenshots/demo-overview-light.webp)

### Application Deployment & Live Build Logs
![ServerDesk Application Deployment and Live Logs](apps/site/public/screenshots/demo-apps-light.webp)

### Overview Dashboard (Dark Mode)
![ServerDesk Overview Dashboard Dark Mode](apps/site/public/screenshots/demo-overview-dark.webp)

---

## Pre-Install Guide

Before running the installer, prepare a fresh **Ubuntu Server 24.04 LTS or 26.04 LTS (`x86_64`)** machine:

1. **System Requirements**
   - **CPU / Arch:** `x86_64` (`amd64`)
   - **Disk:** At least `5 GB` free root disk space (enforced by installer preflight)
   - **RAM:** `1 GB` minimum (`2–4 GB+` recommended for Next.js builds + PostgreSQL)
   - **Access:** `root` or `sudo` user

2. **Update Your Ubuntu Server**
   ```bash
   sudo apt update && sudo apt upgrade -y
   sudo apt install -y curl git ca-certificates
   ```

3. **Set Hostname & DNS (Recommended for HTTPS)**
   ```bash
   sudo hostnamectl set-hostname panel.yourdomain.com
   ```
   Point an `A` (and optional `AAAA`) DNS record for `panel.yourdomain.com` to your server's public IP before issuing Let's Encrypt certificates.

---

## How to Install

Run the verified unattended installer from the repository (takes a few minutes to bootstrap Node.js 22, Docker, PostgreSQL, Caddy, `nftables` isolation, and `systemd` services):

```bash
git clone https://github.com/manoj-nehete/serverdesk.git /opt/serverdesk
cd /opt/serverdesk
sudo bash installer/bootstrap.sh
```

*(Short-URL alias once hosted: `curl -fsSL https://get.serverdesk.io | sudo bash`)*

### What Success Looks Like
At the end of installation, the terminal prints:
- `ServerDesk Installation Complete!`
- Your **Setup Wizard URL** (`http://<YOUR_SERVER_IP>`) and panel URLs (`:2087`, `:2083`, `:2096`, `:8443`)
- A **One-Time Setup Token** (valid for **30 minutes**)

Open `http://<YOUR_SERVER_IP>` in your browser, paste the Setup Token, create your **Owner (`root`)** account, and enroll **TOTP 2FA** (authenticator app + recovery codes).

---

## How to Use (Quick Walkthrough)

1. **Sign in as Owner (`:2087`):** Open `https://panel.yourdomain.com:2087` (or `https://<IP>:2087`) and sign in with your Owner credentials + 2FA.
2. **Connect Your Domain & HTTPS:** Go to **SSL / TLS** or **Applications**, add your domain, and let Caddy automatically provision and renew Let's Encrypt TLS certificates.
3. **Deploy Your First App:** Go to **Applications → Deploy**, choose **Public Git**, **Private Git Sync**, **Static Upload**, or **Hello World**, and watch live build logs until the status turns `RUNNING`.
4. **Databases & Files:** Manage PostgreSQL schemas and tables directly in the UI or via **pgAdmin 4** (`:8443`), and edit app files in the new-tab **File Manager** & **Code Editor**.
5. **Email & Webmail:** Add a mail domain, create mailboxes, verify SPF/DKIM/DMARC/PTR deliverability records, and open **Roundcube Webmail** on `:2096`.
6. **Add Team / User Accounts:** Community Edition supports **1 Owner + up to 3 standard user accounts** (`:2083`).

---

## Login & Service Ports Reference

All custom HTTPS ports are **Cloudflare-compatible** and automatically configured in Caddy and UFW by `installer/bootstrap.sh`:

| Port | Protocol | Service | Intended User | Recommended Exposure |
| :--- | :--- | :--- | :--- | :--- |
| **`80`** | TCP / HTTP | Setup Wizard & Let's Encrypt ACME | Setup Operator / ACME | **Public** |
| **`443`** | TCP / HTTPS | Hosted Apps & Main Ingress | Visitors & App Users | **Public** |
| **`2087`** | TCP / HTTPS | **Owner & Reseller Control Panel** | Server Owner / Resellers | **Restricted** (Operator IP/VPN or Cloudflare) |
| **`2083`** | TCP / HTTPS | **Customer / User Panel** | Standard User Accounts | **Public** (or Restricted) |
| **`2096`** | TCP / HTTPS | **Roundcube Webmail** | Mailbox Users | **Public** |
| **`8443`** | TCP / HTTPS | **pgAdmin 4 Database GUI** | Database Admins / Devs | **Restricted** (Operator IP / VPN) |
| **`22`** | TCP / SSH | Host Admin & Emergency Tunnel | Server Operator | **Restricted** (Key-only auth) |

- **Optional Mail Stack Ports:** `25` (SMTP), `587` (Submission TLS), `465` (SMTPS), `993` (IMAPS) — only needed if running a full mail server instead of an external SMTP relay.
- **Internal Loopback Only (`127.0.0.1` — Never Expose Publicly):** `3100` (`serverdesk-api`), `5432` (PostgreSQL), `5050` (`serverdesk-pgadmin` container), `2019` (Caddy Admin API).

---

## Basic Error Fixes & Troubleshooting

Run these commands on your Ubuntu server if something goes wrong:

### 1. Installer failed or stopped midway
```bash
sudo tail -n 100 /var/log/serverdesk-bootstrap.log
uname -m && cat /etc/os-release && df -h /
```
*Verify OS is Ubuntu `24.04` or `26.04` (`x86_64`) and `/` has at least `5 GB` free.*

### 2. Panel UI not loading / API down
```bash
sudo systemctl status serverdesk-api serverdesk-worker --no-pager
curl -sf http://127.0.0.1:3100/api/health
```
Restart if needed:
```bash
sudo systemctl restart serverdesk-api serverdesk-worker
sudo journalctl -u serverdesk-api -n 80 --no-pager
```

### 3. HTTPS / Let's Encrypt or Reverse Proxy errors
```bash
dig +short panel.yourdomain.com
sudo systemctl status caddy --no-pager
sudo journalctl -u caddy -n 80 --no-pager
```
*Confirm `dig +short` returns your server's public IP and ports `80`/`443` are open.*

### 4. Firewall blocking login ports (`2087`, `2083`, `2096`, `8443`)
```bash
sudo ufw status
sudo ufw allow 80,443,2083,2087,2096,8443/tcp
```

### 5. Setup Wizard unreachable over public IP (use SSH tunnel)
```bash
ssh -L 3100:127.0.0.1:3100 root@<YOUR_SERVER_IP>
```
Then open `http://127.0.0.1:3100` in your local browser.

---

## Community vs. ServerDesk Pro

| Capability | Community (Open Source) | Pro / Reseller / Enterprise |
| :--- | :--- | :--- |
| **License** | Apache License 2.0 | Commercial License ([Buy Pro](https://serverdesk.6t9.net/pro)) |
| **Accounts** | 1 Owner + up to 3 standard users | **Unlimited accounts** |
| **Reseller Hierarchy** | Not included | Multi-tenant Reseller accounts & sub-users |
| **Hosting Packages & Quotas** | Not included | CPU, RAM, disk, DB & email package limits |
| **White-Label & KVM Pools** | Not included | Custom branding & KVM host pools |

Upgrade anytime without reinstalling or migrating your existing apps: **[serverdesk.6t9.net/pro](https://serverdesk.6t9.net/pro)**

---

## Support & License

- **Issues & Contributions:** [GitHub Issues](https://github.com/manoj-nehete/serverdesk/issues)
- **Technical Support:** `support@serverdesk.6t9.net`
- **General / Licensing Inquiries:** `contact@serverdesk.6t9.net`
- **License:** Licensed under the **Apache License 2.0**. See [LICENSE](./LICENSE).
