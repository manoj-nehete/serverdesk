# JavaScript Hosting Panel Build Plan

## Goal

Build a self-hosted control panel for shared React, Node.js, Express, and Next.js hosting on Ubuntu. Support direct customer hosting on a VPS, plus direct shared hosting and reseller VM pools on dedicated servers. Customers use the panel to deploy apps, connect domains, manage releases, and create domain mailboxes with Roundcube webmail.

Start with an invite-only shared hosting pilot. Operators create customer accounts, assign hosting limits, and manage service status from the panel. **Billing is deferred.**

## Build first

**Deploy an Express app from Git into an isolated workload on a shared Ubuntu VPS and serve it over HTTPS.** Use operator-created test accounts. This proves the installer, job worker, workload runtime, routing, and release lifecycle for the first hosting mode.

1. Run the bootstrap command on a clean Ubuntu Server 26.04 LTS x86-64 host. Complete the installation wizard to configure the panel address, owner profile, core services, and HTTPS before opening the admin dashboard.
2. Register the VPS as a shared workload node running Docker Engine. Use a small Express repository with a lockfile (`npm`, `pnpm`, or `yarn`) and a health endpoint (`/health`), binding to `0.0.0.0:$PORT`. Configure an isolated Docker network, non-root sandbox, and resource limits for each test tenant.
3. Add an admin deployment form with Git URL, branch, start command, port, and encrypted environment variables. Resolve the branch to a commit and queue a serialized per-app job in PostgreSQL (`pg-boss`). Run dependency installation and the build inside a short-lived sandbox for that tenant to produce an immutable local OCI release image.
4. Start the candidate release container, verify its health check, and route a platform-provided HTTPS subdomain (via wildcard base domain `*.apps.<domain>` with DNS-01, or `sslip.io` / path-based fallback in IP-only mode) to it via Caddy. Stream live build and runtime logs and display the commit, deployment status, and URL in the UI.
5. Deploy a second healthy commit with zero-downtime cutover and graceful `SIGTERM` drain of the previous container. Then deploy a broken commit and verify that the healthy release keeps serving. Roll back to the first commit's retained image. Restart the worker and Caddy and verify startup reconciliation keeps routes, running containers, and PostgreSQL state in agreement.

**Milestone complete when** the workflow can be repeated from a clean install, two test tenants can deploy on the same VPS, and a failed deployment leaves the last healthy release online.

## Installation command and first-run wizard

### Stage 1 · Bootstrap from SSH

- The server owner runs one versioned installer command as an authorized administrator on the Ubuntu VPS or dedicated server. Publish the actual command with the installer release.
- Check OS and architecture, available memory and disk, package and Internet access, existing Docker and panel installs, port conflicts, and networking. Install or verify Docker Engine and the minimum components needed to launch the wizard. Detect KVM only for the local customer-VM option.
- After bootstrap succeeds, print a local setup URL, SSH tunnel instructions, and a short-lived, single-use setup token. Bind the setup listener to loopback and require the token before the browser can create the first owner. Allow the owner to reissue an expired token from SSH.
- Keep bootstrap reruns safe. Preserve existing panel state and show an actionable error for a conflicting setup. Record progress in a local log with secrets omitted.

### Stage 2 · Complete setup in the browser

| Screen               | What the owner configures or sees                                                                                                                                                                                                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server check         | See the detected server, resource availability, Docker status, port checks, and setup warnings. Choose a deployment mode supported by the host.                                                                                                                                                                                                                                    |
| Panel hostname       | Enter a **mandatory** hostname such as `panel.example.com` or use a public IPv4 or IPv6 address as the canonical panel address. Validate the address, DNS where applicable, and public reachability for certificate issuance. Keep the panel address distinct from customer application domains.                                                                                   |
| Server owner profile | Save **Name (first name)**, **Last Name**, **Email**, **Mobile No**, **Address**, **ZIP or postal code**, and **Country**. Use the email as the verified owner contact and collect the other profile fields without using them to authenticate the owner. Store the profile privately and exclude it from customer views and diagnostics.                                          |
| Owner sign-in        | Create the owner login and password, enroll an authenticator app, and save one-time recovery codes before enabling dashboard access. Use the bootstrap token to authorize creation of the first owner account.                                                                                                                                                                     |
| Required components  | Install or configure the panel web UI and API, PostgreSQL, migrations, deployment worker and job storage, Caddy, certificate storage, and the workload connection. Show a per-component status of pending, installing, healthy, or failed, with masked logs and a retry action. Run functional health checks before marking each dependency ready.                                 |
| Hosting mode         | Choose **Direct shared hosting on this VPS** or **Dedicated server with shared hosting or reseller VMs**. Offer a second workload node where available. Check KVM/libvirt and available resources before allowing local VM provisioning.                                                                                                                                           |
| Email service        | Optionally connect the mail server and Roundcube webmail, verify the integration, and confirm outbound mail prerequisites before enabling customer mailboxes.                                                                                                                                                                                                                      |
| Notifications        | Use the verified owner email for installation failures, errors, suspicious sign-ins or security activity, and certificate renewal failures. Configure SMTP or a supported email provider and send a test message. Start with redacted error summaries and links to authenticated logs. Show delivery failures in diagnostics and allow email delivery setup to be completed later. |
| HTTPS and finish     | Obtain and verify a free Let's Encrypt certificate, check the canonical HTTPS URL and login page, remove the temporary setup listener, and send the owner to the dashboard. Persist completed steps so the wizard can resume after a restart or failed step.                                                                                                                       |

### Canonical login and free Let's Encrypt HTTPS

- If the owner chooses `panel.example.com`, serve the dashboard, login, auth callbacks, and session cookies on that hostname. A direct IP request must never show the panel login in hostname mode: redirect raw-IP HTTP (`:80`) requests to `https://panel.example.com`, and reject or drop raw-IP HTTPS (`:443`) requests at TLS/SNI. If the owner explicitly chooses an IP, that exact public IP becomes the panel address.
- Configure Caddy to use **Let's Encrypt** for public panel and customer-domain certificates. Automatically issue and renew certificates after validating the configured address and domain ownership where applicable. Use HTTP-01 or TLS-ALPN-01 when reachable, and support DNS-01 for eligible DNS names when a DNS provider is configured. Store certificate data persistently.
- For public IP mode, verify that the pinned ACME client supports IP identifiers and the Let's Encrypt `shortlived` profile. IP certificates are valid for **160 hours** and use HTTP-01 or TLS-ALPN-01. Test renewal and display certificate status and expiry in the admin panel. Private IP addresses require a separate private-access setup and are outside the public Let's Encrypt flow. [Let's Encrypt IP certificates](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability), [challenge types](https://letsencrypt.org/docs/challenge-types/).
- If certificate issuance fails, keep the setup available through the SSH tunnel and report the DNS, reachability, or certificate problem. Activate the public login only after trusted HTTPS is verified. [Let's Encrypt](https://letsencrypt.org/about/), [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https).

**Installer acceptance:** Verify the full flow on a clean VPS and dedicated-server setup. Exercise both hostname and public IP modes, interruption and resumption, a failed component and retry, blocked direct-IP login in hostname mode, a working test alert, and certificate renewal. Verify that the owner profile remains editable after setup and that the setup URL cannot create another owner.

## Architecture and hosting modes

| Mode                                         | Infrastructure                                                                                                                                                                                                             | Who manages customer accounts                                                                                           |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **VPS · Direct shared hosting**              | Ubuntu and Docker Engine run projects for several customers on the same VPS. Serve React and exported Next.js sites as static files. Place Express and server-rendered Next.js processes in separate sandboxed containers. | The server owner or a delegated operator.                                                                               |
| **Dedicated server · Direct shared hosting** | Use KVM/libvirt to create one or more shared hosting VMs. Each VM is a Docker workload node that can serve multiple customers. Add another VM when the current pool reaches measured capacity.                             | The server owner or a delegated operator.                                                                               |
| **Dedicated server · Reseller hosting**      | Assign a shared hosting VM or VM pool to a reseller. Its customers share the assigned capacity. A dedicated server can run direct and reseller pools side by side.                                                         | The reseller manages accounts in its assigned pool. The server owner controls VM placement, quotas, and infrastructure. |

| Layer              | Implementation                                                                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host OS            | Ubuntu Server 26.04 LTS x86-64. Qualify Ubuntu 24.04 LTS if the launch provider requires it.                                                                                                                                                                        |
| Panel              | React (Vite + TypeScript) dashboard, Fastify (Node.js/TypeScript) API, PostgreSQL (Drizzle ORM), and a `pg-boss` background worker (no Redis required in Phase 1). Scope operator, reseller, and customer permissions at the API.                                   |
| Workload placement | Record which VPS or hosting VM serves each account. Use separate build and runtime sandboxes with CPU, RAM, disk, process, and network controls. Evaluate gVisor with Docker Engine for public shared hosting and verify compatibility before onboarding customers. |
| Routing and TLS    | Caddy routes public traffic and manages free Let's Encrypt certificates for eligible panel and app addresses. Start with platform subdomains, then add verified customer domains.                                                                                   |
| Email              | Run a dedicated mail server (Postfix/Dovecot) on a separate mail VPS or dedicated-server VM. Use Roundcube as the webmail client and manage mailboxes from the hosting panel.                                                                                       |
| State              | Track operators, resellers, customers, service limits, hosting pools, VM assignments, projects, releases, jobs, domains, mailbox references, and audit events in PostgreSQL. Retain deployment artifacts for rollback.                                              |

Direct shared hosting on a VPS runs workloads on the VPS itself. KVM is required on the dedicated server for local hosting VMs. One hosting VM can serve many customers. [Ubuntu KVM and libvirt](https://ubuntu.com/server/docs/virtualization-libvirt/), [gVisor sandbox architecture](https://gvisor.dev/docs/), [Docker resource constraints](https://docs.docker.com/engine/containers/resource_constraints/).

## Unbreakable system design

Design the control plane and workload runtime so that no single crash, bad deploy, disk spike, or compromised tenant container can take down neighboring apps or the host.

### 1. Control-plane privilege separation

- **Internet-facing API (`serverdesk-api`):** Runs as an unprivileged system user with access only to PostgreSQL and `pg-boss` job submission. It has **no** Docker socket access, **no** Caddy Admin API access, and **no** root privileges.
- **Host agent / worker (`serverdesk-worker`):** Runs as a separate `systemd`-managed service that pulls jobs from PostgreSQL and performs privileged operations (Docker lifecycle, Caddy Admin API updates on loopback/Unix socket, `systemd`/KVM management).
- **Data-plane independence:** Caddy and running customer containers operate independently of the panel. If `serverdesk-api` or `serverdesk-worker` restarts or crashes, all live customer apps keep serving traffic and renewing TLS certificates.

### 2. Tenant & network isolation

- **Per-tenant Docker networks:** Every tenant gets an isolated Docker bridge network (`--icc=false`) so containers from Tenant A cannot reach Tenant B.
- **Host & metadata egress block:** Host `nftables`/`iptables` rules block build and runtime containers from reaching cloud metadata endpoints (`169.254.169.254`, `fd00:ec2::254`), host loopback, and private control-plane ports (PostgreSQL, Caddy Admin API `:2019`, Panel API).
- **Container hardening:** Run build and runtime containers as unprivileged per-tenant UIDs/GIDs with `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `pids-limit`, and strict CPU, RAM, and disk quotas. Evaluate gVisor (`runsc`) before public onboarding.

### 3. Crash-safe state & startup reconciliation

- **Single source of truth:** PostgreSQL stores all desired state (`apps`, `releases`, `routes`, `jobs`, `audit_events`).
- **Serialized per-app deploys:** Acquire a per-app lock/queue key so concurrent deploys for the same app never race.
- **Reconciliation loop:** On `serverdesk-worker` or Caddy startup, reconcile PostgreSQL desired state against running Docker containers and active Caddy routes. Clean up orphaned candidate containers, restore missing Caddy routes, and mark interrupted in-flight jobs safely as failed/retriable without disturbing the active healthy release.

### 4. Immutable releases & zero-downtime cutover

- **Immutable OCI artifacts:** Each build produces a tagged local Docker/OCI image (`release-<id>`). Rollbacks switch back to the retained image without rebuilding.
- **Health-gated cutover & drain:** Start the candidate container → inject `PORT` (bind `0.0.0.0:$PORT`) → pass HTTP/TCP health checks → atomically update Caddy via Admin API → wait a short drain window → send `SIGTERM` to the old container. If any step fails, discard the candidate and leave the previous release online.

### 5. Disk protection, secrets & disaster recovery

- **Disk circuit breakers & retention:** Enforce Docker log rotation (`max-size`, `max-file`), retain only the last `N` (e.g., 3–5) release images per app for rollback, prune stale build cache, and reject new builds before root/var disk reaches critical capacity.
- **Encrypted secrets & master-key backup:** Encrypt environment variables, 2FA TOTP secrets, and Git deploy keys at rest with AES-256-GCM using a host-stored master key. Back up PostgreSQL, Caddy ACME certificate storage, and the master encryption key (stored separately/encrypted) so full-node recovery is deterministic.

### 6. Repository & workspace layout

- `apps/web`: React + Vite + TypeScript control-plane UI.
- `apps/api`: Fastify TypeScript API (auth, RBAC, 2FA, audit log, `pg-boss` producer).
- `apps/worker`: `pg-boss` consumer & host agent (Git fetch, build sandbox, Docker runtime, Caddy Admin API sync, reconciliation).
- `packages/shared`: Shared TypeScript types, validation schemas, and crypto helpers.
- `installer/`: Versioned idempotent Ubuntu bootstrap script, `systemd` unit templates, and local VM test harness (Multipass/Lima for Ubuntu 26.04 LTS).

## Delivery phases

| Phase                             | Deliverables                                                                                                                                                                                                                                                                                                                                                                            | Acceptance                                                                                                                                                                |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. VPS shared hosting             | Ubuntu bootstrap and wizard, operator-created test tenants, owner and operator 2FA, admin Deploy screen, shared Docker workload node, immutable Express OCI build and runtime, HTTPS, live log streaming (SSE), health checks, log rotation, image retention, startup reconciliation, and rollback.                                                                                     | Two accounts deploy independently on one VPS with network/egress isolation. A broken release leaves the previous version live, including after a worker or Caddy restart. |
| 2. App types and customer panel   | React static builds with SPA routing, static Next.js exports, Express and Node.js services, and server-rendered Next.js. Add private Git repositories, project directories, Node.js version selection, encrypted environment variables, custom domains with DNS pre-flight checks, suspended-app (`503`/`403`) routing, deployment history, customer limits, and customer 2FA settings. | Sample apps deploy through the UI. A React frontend and Express API can share a domain with an explicit /api route. Cross-account access checks pass.                     |
| 3. Dedicated server and resellers | Register KVM/libvirt hosts, create one or more shared hosting VMs, and assign pools to direct customers or resellers. Add delegated customer management, pool quotas, and mandatory reseller 2FA.                                                                                                                                                                                       | A direct pool and a reseller pool can coexist on a dedicated server. Resellers can manage only their own customers, apps, and assigned capacity.                          |
| 4. Email and Roundcube            | Connect the separate mail server, verify domains, provision mailboxes, configure quotas and aliases, and provide a Webmail link.                                                                                                                                                                                                                                                        | A mailbox created in the panel sends and receives mail through Roundcube and a desktop or mobile mail client, and a backup restore succeeds.                              |
| 5. Hosting pilot                  | Test fresh installs, upgrades, TLS renewal, monitoring, capacity, backups, recovery, and support procedures. Expand toward Coolify parity after validating the hosting modes.                                                                                                                                                                                                           | Two test tenants complete onboarding and deployment. Verify delegated reseller access, measured workload limits, and app and mailbox restore before expanding access.     |

## Account and service management

Operators create, suspend, restore, and close accounts from the admin dashboard. Resellers manage the same actions for customers in their assigned pool within the limits set by the server owner. Suspension pauses deploys and removes public app routes while retaining releases, settings, and data according to the service policy. Define mailbox suspension and retention behavior separately so email data survives app suspension and can follow the configured recovery policy. Make provisioning and lifecycle jobs safe to retry and audit all service changes.

## Two-factor authentication for panel users

Use an authenticator app with time-based one-time passwords (TOTP) for the first release. Require 2FA for owners, operators, and resellers. Give customers the option to enroll from **Account → Security** and let the operator require it for a customer group. Apply the policy to existing accounts at their next sign-in, with enrollment access only until required setup is complete.

| Flow                                | Panel behavior                                                                                                                                                                                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Setup                               | Recheck the user's password, show a QR code and manual setup key, and require a valid authenticator code before enabling 2FA. Display single-use recovery codes once and let the user download them.                                                                                                                         |
| Sign-in                             | Verify the password, then prompt for an authenticator code or a single-use recovery code. Issue the dashboard session after both checks pass. Rate-limit attempts and reject reused codes.                                                                                                                                   |
| Change authenticator or disable 2FA | Require recent password and second-factor verification, enforce role policy, revoke the old factor and recovery codes as appropriate, and send a security alert.                                                                                                                                                             |
| Lost device                         | Accept a saved recovery code after password verification and guide the user through re-enrollment. For loss of both the device and codes, use a documented, audited recovery process with identity verification. Provide an SSH-only owner recovery procedure on the host and require re-enrollment before dashboard access. |

Encrypt authenticator secrets at rest, store recovery codes as hashes, and keep secrets and codes out of logs. Audit enrollment, factor changes, recovery, and suspicious attempts. Use verified email for alerts about those events. This scope covers hosting-panel accounts. Roundcube mailbox sign-in is a separate access flow. [OWASP multifactor authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html).

**Acceptance:** Verify setup for all account roles, enforced enrollment for privileged accounts, successful sign-in with an authenticator, rejection of invalid or reused codes, single-use recovery, password reset with 2FA still enforced, factor replacement, and recovery audit entries. Confirm pending 2FA sessions cannot access protected dashboard routes or APIs.

## Requirements before customer onboarding

- Enforce API authorization for every customer and reseller resource. Secure the control plane and keep operator credentials, the database, and provisioning endpoints inaccessible to workloads.
- Run dependency installation and builds in short-lived sandboxes and keep runtime sandboxes scoped to the workload owner. Keep Docker sockets and host mounts inaccessible to customer code.
- Enforce CPU, memory, storage, process, and build-concurrency limits. Benchmark static and Node.js workloads separately and test build contention on a live workload node before setting plan limits.
- Store credentials securely and keep secrets out of logs, links, and support diagnostics.
- Switch traffic after the new release passes its health check. Serialize updates per app and reconcile deployment jobs after restarts.
- Exercise app, panel, and mailbox backups by restoring them. Document retention and account removal behavior before onboarding customers.

## Decisions before launch

- Initial VPS provider and the dedicated-server hardware and KVM settings for reseller and direct pools.
- Customer and reseller quotas, node placement rules, resource measurements, and backup and retention terms.
- Panel and mail hostnames, DNS provider, and mail-server SMTP and reverse DNS support.

## Coolify feature parity

Baseline reviewed 19 December 2026. The target is the documented active self-hosted feature set, with JavaScript as the first supported application family. Dockerfiles, images, Compose, and buildpacks provide a path for other stacks. Track documented beta and deprecated workflows separately. Review the docs index, API, CLI, and release notes against the implementation checklist before declaring parity. [Coolify docs index](https://coolify.io/docs/llms.txt), [release notes](https://github.com/coollabsio/coolify/releases).

| Area                       | Parity requirements                                                                                                                                                                                                                                                                                                                                                                                      | Delivery                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Installation and upgrades  | Ubuntu bootstrap command, installation wizard, owner profile and canonical panel address, health and version information, manual or automatic updates, backups before upgrades, and documented recovery or downgrade.                                                                                                                                                                                    | Pilot baseline, then Parity 1             |
| Infrastructure             | Connect and validate remote servers over SSH, manage SSH credentials and host keys, set build and deployment roles, configure network destinations, inspect resources, and attach or remove servers. Add cloud provisioning connectors for Hetzner, DigitalOcean, Vultr, and Hostinger after validating the launch provider. Cover resource moves and track server transfer separately while it is beta. | Parity 1–2                                |
| Git sources                | Public and private Git, GitHub App and deploy keys, GitLab, Bitbucket, Gitea, Forgejo, Codeberg, other Git-compatible sources including custom origins via deploy key, branch or commit selection, Git submodules and LFS, shallow clones, source reconnect, and monorepo path filtering.                                                                                                                | GitHub pilot, then Parity 1               |
| Build inputs               | Static sites, framework detection and configuration discovery, Nixpacks compatibility, Railpack as an opt-in until qualified, repository or inline Dockerfiles, repository or pasted Compose definitions, and prebuilt public or private registry images. Support registry credentials, push/pull, retained images, build cache controls, build secrets, and validated runtime options.                  | Pilot static and Node.js, then Parity 1   |
| Application controls       | Install, build, start, and post-deploy commands. Root directory, ports, labels, restart policies, CPU and memory limits, health checks, persistent volumes, customer-scoped directory and file mounts, and operator-approved GPU access. Add framework recipes for Next.js, Vite, Vue, Nuxt, and SvelteKit.                                                                                              | Pilot basics, then Parity 1–2             |
| Releases and CI            | Manual, Git event, bulk tag, and external CI deployments. Build queue, logs, cancellation, deployment history, tagged image rollbacks, health-gated rolling updates on supported workloads, and GitHub or supported merge-request previews with scoped variables, URLs, status feedback, and cleanup. Add dedicated build servers and optional isolated GitHub Actions runners.                          | Pilot release safety, then Parity 1–2     |
| Projects and collaboration | Projects, production/staging/custom environments, team invitations, ownership transfer, roles, scoped access to individual resources, team/project/environment/server variables, and separate build, preview, and runtime values. Include resource clones, moves, tags, and audit history.                                                                                                               | Pilot ownership checks, then Parity 1     |
| Access and identity        | Password access, 2FA, passkeys, OAuth providers, OpenID Connect SSO, account lifecycle, invite controls, team policy, and revocable scoped automation credentials.                                                                                                                                                                                                                                       | Pilot authentication, then Parity 1–2     |
| Network and routing        | Generated and custom domains, DNS checks, host and path routing, redirects, automatic TLS, custom certificates, DNS challenges and wildcard certificates, HTTP access controls, proxy middleware, maintenance/error pages, and private networks. Add Cloudflare Tunnel integration and documented Caddy, Traefik, and custom proxy options.                                                              | Pilot Caddy and TLS, then Parity 1–2      |
| Services and templates     | One-click Compose catalog and custom Compose stacks. Parse and manage service components, domains, variables, storage, health, logs, updates, and clone/move/delete operations. Track all active catalog entries in a versioned manifest, validate them in batches, and report operator restrictions or incompatibilities per template.                                                                  | Parity 2                                  |
| Databases                  | Standalone PostgreSQL, MySQL, MariaDB, MongoDB, ClickHouse, Redis, Dragonfly, and KeyDB. Track SQLite support under experimental parity. Include generated credentials, private connection strings, resource limits, health, logs, imports, version settings, and opt-in public access controls.                                                                                                         | PostgreSQL and Redis first, then Parity 2 |
| Backup and recovery        | Scheduled database and app-volume backups with retention and restore workflows. Cover engine-specific support, local storage, S3-compatible storage, SFTP, FTPS, WebDAV, backup history and alerts, and control-plane backup, restore, and migration. Track restoration limits per engine and test each supported path.                                                                                  | Pilot restore proof, then Parity 2        |
| Operations                 | Browser terminal, start/stop/restart, server and workload health, metrics and traffic analytics, log streaming and external log drains, scheduled commands with history, image scanning, OS patch visibility, disk cleanup, and Docker image management. Customer terminals operate inside their own workloads. Host access is reserved for operators.                                                   | Pilot logs and health, then Parity 2      |
| Notifications              | Deployment, workload, backup, task, and server events via email, Discord, Telegram, Slack/Mattermost, Pushover, and webhooks.                                                                                                                                                                                                                                                                            | Pilot email, then Parity 2                |
| Automation                 | Versioned REST API with scoped authorization, rate limits and documentation, deploy webhooks, CLI, config import/export and review/apply workflows, and tenant-scoped MCP for supported operations. Require explicit authorization for destructive or sensitive actions.                                                                                                                                 | Parity 2–3                                |
| Scaling and portability    | Multi-server deploys using consistent registry images, separate build capacity, health-aware load balancing through supported proxies or external load balancers, app and service migration, and connected-server transfer. Track deprecated Docker Swarm as a migration path.                                                                                                                           | Parity 3                                  |

**Parity sources** [Applications](https://coolify.io/docs/applications), [Services and catalog](https://coolify.io/docs/services), [Databases](https://coolify.io/docs/databases/), [Servers](https://coolify.io/docs/core/infrastructure/servers/overview), [Scaling](https://coolify.io/docs/core/infrastructure/scaling/overview), [Monitoring](https://coolify.io/docs/core/observability/monitoring/overview), [API](https://coolify.io/docs/api/overview), [Docs index for CLI and MCP](https://coolify.io/docs/llms.txt).

## Advanced features for hosting operators

These proposals extend the documented Coolify workflows for operators managing shared and reseller hosting. The comparison is against the public documentation reviewed above. Custom integrations and upcoming Coolify releases can change what overlaps.

| Priority | Feature                                                                                                                                                                                                                                      | Acceptance                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pilot    | **Shared-hosting quotas and tenant isolation.** Enforce compute, disk, project count, and build concurrency limits per account and reseller pool.                                                                                            | A workload reaching its limit leaves other accounts running. Operators can see remaining capacity per node and pool.                                                                                                                                                                                                                                                                             |
| Next     | **Usage and capacity reports.** Track bandwidth, build minutes, storage, and compute for capacity planning and customer quota alerts.                                                                                                        | Reprocessing a reporting period preserves accurate totals, and customers can see how much of their quota they have used.                                                                                                                                                                                                                                                                         |
| Next     | **White-label reseller accounts.** Branded domains and notifications, delegated customer administration, and service ownership transfers.                                                                                                    | A reseller can manage its assigned accounts and capacity without access to any other reseller or operator pool.                                                                                                                                                                                                                                                                                  |
| Next     | **Next.js production toolkit.** Support standalone SSR builds, deployment-aware caching for ISR across replicas, environment promotion, and preview environments backed by sanitized datasets.                                               | Two replicas meet the same cache and revalidation tests. A pull-request preview cannot read production secrets or writable production databases.                                                                                                                                                                                                                                                 |
| Next     | **Verified recovery and customer restore requests.** Restore into an isolated destination, verify the app and data, report recovery time and recovery point, and later add PostgreSQL point-in-time recovery and cross-region backup copies. | A customer or operator can see the last verified recoverable backup. A restore is tested before any live traffic switch.                                                                                                                                                                                                                                                                         |
| Later    | **Managed traffic and scaling.** Provision load balancers from the panel, place replicas using capacity and region rules, autoscale within plan limits, and add weighted canary or blue-green releases with health-based rollback.           | An unhealthy canary is removed automatically. Scaling honors spending and capacity limits, and stateful workloads have explicit support rules. Coolify documents multi-server deployment and load balancing options. The extension here is automated provider provisioning and policy-driven traffic management. [Coolify scaling](https://coolify.io/docs/core/infrastructure/scaling/overview) |
| Later    | **Fleet maintenance and customer status.** Provide drain mode, planned node evacuation, per-customer incident timelines, maintenance notices, capacity forecasts, and downloadable SLA reports.                                              | An operator can drain a node with a documented migration path. Incident reports show which customers were affected and when service recovered.                                                                                                                                                                                                                                                   |
| Later    | **Build and release policy.** Add protected production approvals, software bills of materials, image signing and provenance verification, and per-plan preview expiration.                                                                   | An unsigned or policy-failing artifact is rejected before production. The release record identifies the commit, image digest, checks, and approver.                                                                                                                                                                                                                                              |
| Later    | **Guided Coolify migration.** Import supported existing project configuration with a dry run and a mapping report, transfer approved persistent data, and perform a DNS cutover with a rollback window.                                      | A sample app migrates from a separate Coolify instance with explicit handling of secrets, volumes, and unsupported settings. [Coolify migration workflows](https://coolify.io/docs/applications/operations/migrate-between-instances)                                                                                                                                                            |
| Later    | **Hosting security and abuse operations.** Add operator review for suspicious usage, configurable per-app request and egress limits, domain ownership dispute handling, and access-boundary audit exports.                                   | An operator can isolate an affected account while preserving an audit trail and continuity for neighboring accounts.                                                                                                                                                                                                                                                                             |

## After the hosting pilot

1. **Parity 1 — Everyday deployment.** Complete build inputs, Git integrations, previews, environments, collaboration, routing, and advanced app configuration. Test against actual React, Express, Next.js and Compose projects.
2. **Parity 2 — Data and operations.** Expand the service catalog, databases, backups, identity, logs, monitoring, notifications, CLI, and operational features. Validate each new engine or template against health checks, volume persistence, upgrades, restoration, and plan restrictions.
3. **Parity 3 — Fleet and automation.** Add dedicated builds, multi-server deployment, migrations, proxy options, and broader configuration and API parity. Verify that running applications remain reachable during a panel outage and that recovery reconciles recorded state.
4. **Operator roadmap.** Prioritize capacity reporting and verified restores after the hosting pilot. Expand white-label reseller features, managed traffic, and fleet tooling according to demand and capacity.

For each parity item, record the upstream reference and snapshot date, supported scope, implementation status, verification case, and any documented restrictions. Treat parity as complete only when the agreed active feature checklist is reviewed and tested.

## Customer email hosting with Roundcube

Use **Roundcube** as the browser-based webmail client. Roundcube is free and open source under GPLv3 or later, with exceptions for skins and plugins. Pair it with a dedicated Postfix/Dovecot mail backend over encrypted IMAP and authenticated SMTP submission. [Roundcube requirements](https://roundcube.net/about/), [Roundcube license](https://roundcube.net/license/).

| Component                          | Customer experience                                                                                                                                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hosting panel email settings       | Verify a domain, review required DNS records, create or suspend mailboxes, reset mailbox passwords, view quotas, and manage aliases and forwarders. Enforce domain ownership and mailbox limits in the panel API.      |
| Roundcube at `webmail.example.com` | Open **Webmail** from the hosting panel and sign in with the full mailbox address and mailbox password. Send, receive, organize, and search messages over HTTPS. Keep mailbox credentials out of links and panel logs. |
| Mail server at `mail.example.com`  | Exchange mail for verified customer domains, store mailbox data, and support mail clients via TLS-protected IMAP and SMTP submission.                                                                                  |

- Run the mail backend on a separate VPS or dedicated-server VM. Make **Connect mail server** an optional administrator wizard step. Validate connectivity and the credentials needed for provisioning without storing provider credentials in customer accounts.
- Before offering service, verify public mail hostname and PTR, SMTP port 25 reachability and provider policy for direct delivery, TLS, and each customer's MX, SPF, DKIM, and DMARC records. Apply per-account sending limits, monitor queues and abuse, and back up both mailbox data and Roundcube settings.
- **First email milestone:** Verify a test domain, provision one mailbox from the panel, sign in through Roundcube, and test inbound and outbound mail with an external provider and a desktop or mobile client. Confirm message restore from backup. Then add aliases, forwarders, customer quotas, and routine mailbox administration.

## cPanel-inspired operator and customer features

Adopted from hosting-panel workflows while keeping the architecture focused on JavaScript workloads, Caddy, and Mailcow:

| Area                         | Features                                                                                                                                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard & Telemetry**    | Top server strip (`Hostname                                                                                                                                                                                                                                         | OS  | Version | Load Averages | Active Alerts`), compact General Info & Statistics quota rail (`Disk`, `Bandwidth`, `Apps`, `Domains`, `Mailboxes` used vs. limit), Last Login IP, and responsive per-role CPU/RAM/Traffic graphs. |
| **Instant Global Search**    | Keyboard-accessible (`⌘K` / `/`) universal search bar indexing apps, tenant accounts, domains, mailboxes, KVM hosts, and panel settings.                                                                                                                            |
| **Email & Deliverability**   | Live `MX`/`SPF`/`DKIM`/`DMARC` deliverability checker, SMTP delivery/bounce tracking (`Track Delivery`), autoresponders, catch-all routing, spam thresholds, and per-mailbox disk usage.                                                                            |
| **Security & Access**        | Scoped revocable API tokens, per-app/tenant IP Blocker (`Caddy` CIDR rules), SSL/TLS certificate inspector, and directory privacy (HTTP Basic Auth for previews).                                                                                                   |
| **Developer & Advanced Ops** | Scheduled cron jobs per app/tenant, `301`/`302` URL redirects, custom error pages, `Track DNS` lookup diagnostic, sandboxed **File Manager** with real-time code editing and automatic JS/TS/JSON syntax error checking, and browser-based container/host terminal. |

## Coolify-Parity & Next-Gen Platform Roadmap

This roadmap brings full **Coolify** feature parity (`https://coolify.io/docs`) into ServerDesk while enhancing every capability with unique architectural safeguards, faster UX, and multi-tenant hosting-panel polish.

### 1. Projects, Environments & Destinations

- **Projects & Environments**: Organize every workload under `Project -> Environment` (`production`, `staging`, `development`, or custom environments), with environment-isolated variables, domains, and resource quotas.
- **Destinations & Multi-Server SSH**: Manage `localhost` and remote Ubuntu servers over SSH with per-server Docker engines, isolated bridge networks, and Sentinel-style live telemetry (CPU, RAM, disk, network, uptime).
- **Unique ServerDesk Enhancement — Interactive Topology Map**: A live dependency graph showing `Domains -> Caddy TLS -> Apps/Services -> Databases -> Servers`, letting operators click any node to jump straight to logs, terminal, or env vars.

### 2. Applications, Compose & Preview Deployments

- **All Deployment Modes**:
  - **4-Mode Deployer**: Static File Upload (`.zip`/`.tar.gz`/`.html`), Sync with Git (Private Repo via GitHub/GitLab/Bitbucket/Gitea OAuth, PAT, or SSH Deploy Key), Public Git Link, and Instant Hello World.
  - **Pre-Built Docker Images & Standalone Dockerfiles**: Deploy directly from Docker Hub / GHCR / private registries or a pasted `Dockerfile` without a Git repo.
  - **Git-Based & Custom Docker Compose**: Deploy multi-container stacks from Git or a pasted `docker-compose.yml` with per-service domain mapping and health checks.
  - **Auto-Detected Buildpacks**: Automatic stack detection (`Node`, `Next.js`, `React/Vite`, `Python`, `Go`, `PHP`, `Static`, `Docker`) with build cache control and custom build/output/start overrides.
- **PR Preview Deployments**:
  - Auto-deploy pull requests to isolated wildcard preview URLs (`https://pr-{{pr_id}}.preview.example.com`) with separate preview environment variables, repository-member access restrictions (blocking untrusted fork PRs by default), and automatic teardown on PR merge/close.
- **Unique ServerDesk Enhancement — Blue/Green Canary Gate & Log Secret Masking**:
  - New releases boot alongside the live container, pass `/health` + readiness checks, and atomically swap Caddy upstreams (zero dropped requests); failed releases auto-discard without touching production.
  - Build and runtime logs automatically redact secret values from `app_env_vars` before streaming or persisting.

### 3. One-Click Services Catalog (360+ Templates)

- **Curated One-Click App Store**: Searchable catalog of open-source services (e.g., n8n, Uptime Kuma, Plausible, Ghost, WordPress, MinIO, Grafana, Supabase, Meilisearch, PocketBase, Directus, Stirling-PDF) deployed via hardened Compose templates with auto-generated secrets, persistent volumes, and automatic Caddy HTTPS.
- **Unique ServerDesk Enhancement — Pre-Flight Template Linter**: Before launching any custom or catalog Compose stack, validate port conflicts, volume permissions, memory limits, and missing secrets in a dry-run check.

### 4. Multi-Engine Databases & S3 Object Storage Backups

- **One-Click Database Engines**: Provision **PostgreSQL** (already live with built-in Table/SQL Studio + pgAdmin 4), plus **MySQL**, **MariaDB**, **MongoDB**, **Redis**, **Dragonfly**, **KeyDB**, **ClickHouse**, and **SQLite** with persistent volumes, resource limits, internal/public connection URLs, and 1-click app linking.
- **S3-Compatible & Multi-Cloud Backups (Budget to Enterprise Presets)**: One-click provider presets with auto-configured endpoints and region templates across the full cost spectrum—**Contabo Object Storage**, **Hetzner Object Storage**, **Backblaze B2**, **Cloudflare R2**, **Wasabi**, **Scaleway**, **Vultr Object Storage**, **DigitalOcean Spaces**, **MinIO (Self-Hosted)**, **Amazon S3**, **Google Cloud Storage (S3 Interop)**, **Azure Blob Storage (S3 Gateway / SAS)**, and **Custom S3 Endpoint**—supporting scheduled, manual ("Back up now"), and pre-upgrade database/volume backups with 1-click restore.
- **Unique ServerDesk Enhancement — Automated Backup Restore Verification**: Periodically test-restore database dumps into an ephemeral container and report checksum + row-count verification in the panel.

### 5. Environment Variables, Shared Secrets & Developer View

- **Normal & Developer (`.env`) Modes**: Toggle between structured key/value cards (with secret masking, locking, and multiline support) and bulk `.env` text editor.
- **Buildtime / Runtime / Literal Flags**: Control whether each variable is injected at build time, runtime, or both, plus `literal` mode to preserve `$` characters without shell expansion.
- **Scoped Shared Variables**: Define shared variables at **Team**, **Project**, **Environment**, or **Server** level and reference them via `{{project.DATABASE_URL}}` or `{{env.API_KEY}}`.

### 6. Notifications, Deploy Webhooks & Web Terminal

- **Multi-Channel Notifications**: Send deployment, backup, resource crash/OOM, scheduled task, and server health alerts to **Email (SMTP)**, **Discord**, **Slack / Mattermost**, **Telegram**, **Pushover**, and **Custom JSON Webhooks** — with auto-disable after consecutive delivery failures and test-ping buttons.
- **Deploy Webhooks & Scoped API**: Trigger tag/branch/resource deploys from GitHub Actions, GitLab CI, or external scripts via scoped deploy-only webhook URLs.
- **Browser Web Terminal & Container Ops**: Interactive xterm.js WebSocket shell directly into any running container or SSH host (owner/admin only), alongside live log streaming, log drains, persistent volume browser, and scheduled Docker image/cache cleanup.
- **Unique ServerDesk Enhancement — Self-Healing Watchdog**: Detects container crash loops and OOM kills, captures the last 100 log lines + memory snapshot before restart, and surfaces root-cause hints in the UI and alert notifications.

### 7. Implementation Phases for Coolify Parity

1. **Phase A — Projects, Environments & Shared Variables**: `projects`, `environments`, and `shared_env_vars` tables + CRUD + `{{scope.KEY}}` resolver + Normal/Developer `.env` editor UI.
2. **Phase B — Multi-Engine Databases & S3 Backups**: Add MySQL, MariaDB, MongoDB, Redis, Dragonfly, KeyDB, ClickHouse containers + S3 storage destination manager + scheduled/verified backup & restore jobs.
3. **Phase C — PR Previews, Git Webhooks & Notifications**: GitHub/GitLab/Bitbucket/Gitea webhook receiver, PR preview lifecycle + wildcard Caddy routing, and Discord/Slack/Telegram/Webhook/SMTP notification dispatcher.
4. **Phase D — One-Click Services, Compose & Web Terminal**: 1-click Docker Compose catalog + custom Compose editor, pre-built Docker image / standalone Dockerfile deploy, and WebSocket `xterm.js` container/host terminal + automated Docker prune.

## Remaining Features Plan (from `features-list.txt`)

All features already implemented (auto-detection, 4-mode deploy, PR previews, rollbacks, Caddy TLS/DNS-01, File Manager/Code Editor/Restoration, multi-engine DBs, S3 multi-cloud backups, 1-click services, shared vars, 2FA, API tokens, telemetry, alerts, and Web Terminal) are excluded below. The remaining capabilities from `features-list.txt` are organized into 4 phases:

### Phase 1 — Advanced Builds, Registries & Multi-Server Scaling

- **Prebuilt Image & Private Docker Registries**: Add registry credentials (Docker Hub, GHCR, AWS ECR, custom OCI registry) and deploy prebuilt images directly without Git.
- **Monorepo Path Filters & Advanced Git/Build Options**: Watch-path filtering for push-to-deploy, Git LFS & submodule toggles, shallow clone depth, build cache control, and `--gpus all` passthrough for GPU workloads.
- **Dedicated Build Servers & Multi-Server Deploy**: Offload heavy Docker builds to a designated SSH build node and deploy the resulting image across multiple target servers.

### Phase 2 — Tunnels, Maintenance Pages, Patching & Migration

- **Cloudflare Tunnels**: Connect apps and SSH via `cloudflared` tunnels without exposing public ports on the host firewall.
- **Maintenance & Custom Error Pages**: Per-app/service maintenance mode toggle and custom `404` / `502` / `503` Caddy fallback pages.
- **Host OS Patching & Resource Migration**: Controlled Ubuntu `apt` security update runner (with pre-patch snapshot) and resource clone/transfer between ServerDesk instances.

### Phase 3 — Persistent Mounts, Log Drains, Traffic Analytics & Tag Deploys

- **Persistent Storage Mounts & SFTP/WebDAV Backups**: Manage named Docker volumes, host directory mounts, and inline config file mounts per app, plus SFTP/FTPS/WebDAV remote backup targets alongside S3.
- **Log Drains & HTTP Traffic Analytics**: Stream container logs to external collectors (HTTP/Syslog/Axiom) and parse Caddy access logs for requests/sec, bandwidth, status codes, and latency charts.
- **Deploy by Tag & Visual Canvas**: Group apps/services by tags (`api`, `edge`) for one-click bulk redeployment and drag-and-drop Canvas topology editing.

### Phase 4 — Enterprise Auth, Secret Vaults, Image Scanning & Config-as-Code

- **Passkeys (WebAuthn), OAuth & OIDC/SSO**: Passwordless WebAuthn passkeys and external SSO/OAuth providers alongside TOTP 2FA.
- **External Secret Managers**: Live secret sync from Doppler, Infisical, and HashiCorp Vault into scoped environment variables.
- **Container Image Vulnerability Scanning**: Pre-boot Trivy CVE scan with configurable severity gate (warn or block on Critical/High).
- **ServerDesk CLI, MCP Server & `serverdesk.json` IaC**: CLI tool + declarative `plan` / `approve` / `apply` configuration-as-code workflow.

## References

- [Ubuntu LTS support schedule](https://ubuntu.com/security/esm)
- [Ubuntu KVM and libvirt documentation](https://ubuntu.com/server/docs/virtualization-libvirt/)
- [Docker Engine installation on Ubuntu](https://docs.docker.com/engine/install/ubuntu/)
- [Docker Engine security](https://docs.docker.com/engine/security/)
- [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)
