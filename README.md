# ServerDesk (Community Edition)

**ServerDesk** is an open-source, self-hosted server & application control panel for Ubuntu VPS and dedicated servers—combining modern PaaS app deployments with classic cPanel-style management.

## Features (Community Edition)
- **App Deployments:** Automatic runtime detection (`Node.js`, `Next.js`, `React`, `Express`, `Docker`, `Static`) with 4 deploy modes: Static Upload, Private Git Sync, Public Git URL, and Instant Hello World.
- **Zero-Downtime & Previews:** PR preview deployments, Git webhooks, and blue/green swaps.
- **Files & Code:** New-tab File Manager, real-time Code Editor with syntax checking, and File & Directory Restoration.
- **Databases:** Self-hosted PostgreSQL manager, live table editor, SQL runner, and integrated **pgAdmin 4** (`:8443`).
- **Email:** Roundcube Webmail (`:2096`), mail domain management, autoresponders, and automated DNS deliverability checks (SPF, DKIM, DMARC, rDNS).
- **SSL / TLS:** Dedicated Let's Encrypt HTTPS management + Cloudflare-compatible custom ports (`2087`, `2083`, `2096`, `8443`).
- **Backups & Security:** S3 multi-cloud backups (AWS, Cloudflare R2, DigitalOcean, Hetzner, Contabo, Azure, etc.), TOTP 2FA with QR setup, IP blocker, and server telemetry.
- **Account Scope:** 1 Owner (`root`) + up to **3 standard user accounts** (single-server Community limit).

## ServerDesk Pro & Reseller
Looking for **WHM-style Reseller accounts**, **Packages & Feature Manager**, **Unlimited Users**, **KVM & Multi-Server Pools**, **White-Label Branding**, and **Billing Automation (WHMCS / Stripe)**?
Upgrade with a commercial **ServerDesk Pro / Reseller** license.

## Unattended Ubuntu Installation
```bash
curl -fsSL https://get.serverdesk.io | sudo bash
```
Supported OS: **Ubuntu 24.04 LTS / 26.04 LTS (x86_64)**.

## License
Licensed under the **Apache License 2.0**. See [LICENSE](./LICENSE) for details.
