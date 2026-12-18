# VIDEYA • Dev testing handover

18 December 2026 | V1.0 | testing | [Configuration inventory](ENVIRONMENT.md) | [Project status, decisions, bugs & roadmap](PROJECT_STATUS_AND_ROADMAP.md) | [Dev checklist](DEV_TESTING.md)

## Scope and architecture

Vishal owns Customer and Admin presentation and QA. Dev is authorized for testing and reporting only. Send defects to Vishal for assignment. Sadar owns PostgreSQL migrations, seed approvals, RLS and RPC grants. Escalate to the relevant owner before changing a contract or permission. Keep main and deployments untouched. Phase 7 and the cart fix are integrated. Phase 8 is frozen on its own branch. Keep V1.1, preview and fixtures off.

Customer and Admin are separate Vite applications. They call the Fastify TypeScript API at http://localhost:5000/api/v1. Supabase supplies Auth and PostgreSQL. The backend enforces sessions, role permissions, stock, prices, GST and order transitions. Never expose service-role credentials to Vite. Use JSON, cookie credentials and the correct browser Origin and Referer for mutations. Preserve validation errors and rate limits. Check backend/src/routes and backend/src/modules/*/routes.ts for schemas before replaying a request. Search uses q. POST /checkout/quote returns server totals. Never infer payment from a redirect.

## Start with offline regressions

Use a fresh directory, Node 24.16.0 and npm. Install requires registry access or a populated cache. Commands use PowerShell from the repository root.

```powershell
git clone --branch testing https://github.com/debasmithrout/VIDEYA.git
Set-Location VIDEYA
git fetch origin testing
git status -sb
git rev-parse HEAD origin/testing
foreach ($dir in 'backend','apps/customer','apps/admin') {
  npm ci --prefix $dir
  if ($LASTEXITCODE) { throw "Install failed in $dir" }
}
foreach ($dir in 'backend','apps/customer','apps/admin') {
  Push-Location $dir
  try { node node_modules/typescript/bin/tsc --noEmit
        if ($LASTEXITCODE) { throw "Typecheck failed in $dir" } }
  finally { Pop-Location }
}
Push-Location backend
try { node node_modules/vitest/vitest.mjs run } finally { Pop-Location }
node --import ./docs/handover/loader.mjs --test --test-concurrency=2 "apps/customer/tests/*.test.tsx"
node --import ./docs/handover/loader.mjs --test --test-concurrency=2 "apps/admin/tests/*.test.tsx"
```

Check the two hashes match. Inspect each suite's exit status. The frontend loader transpiles tests, resolves aliases and blocks default fetch. These tests do not exercise a live database.

## Prepare a fresh isolated database on Dev's machine

1. Start Docker Desktop only on an approved isolated machine. Check docker info and ensure there is no pre-existing videya-local project or conflicting host port. Existing stacks need a separate backup and owner review. Use Supabase CLI 3.6.0. Read [the hardening procedure](../SUPABASE_SECURITY_AND_RECOVERY.md). Initial creation can briefly publish wildcard listeners. Isolate networking during creation after prerequisites are cached. The elevated wrapper attempts temporary firewall changes, which require owner permission.
2. For a new project only, prepare the work directory and copy all ten reviewed migrations before startup.

```powershell
$wd = Join-Path (Get-Location) 'tmp/videya/videya-local'
if (Test-Path $wd) { throw 'Review existing project first' }
New-Item -ItemType Directory -Path $wd | Out-Null
supabase init --workdir $wd
if ($LASTEXITCODE) { throw 'Initialization failed' }
New-Item -ItemType Directory -Force -Path "$wd/supabase/migrations" | Out-Null
Copy-Item supabase/migrations/*.sql "$wd/supabase/migrations/"
```

3. In the generated Supabase config confirm project_id is videya-local, db.migrations enabled and db.seed disabled. Keep API, database and local SMTP viewer on 54321, 54322 and 54324. Disable unused Studio, analytics, pooler and edge runtime. Start via the wrapper only. Stop testing if any project listener is exposed beyond 127.0.0.1 or health fails.

```powershell
./scripts/supabase/start-local-hardened.ps1 -WorkDir $wd -ProjectId videya-local -SupabaseExe (Get-Command supabase).Source
docker ps --filter "name=videya-local" --format "{{.Names}} {{.Ports}}"
Get-NetTCPConnection -State Listen -LocalPort 54321,54322,54324
supabase migration list --local --workdir $wd
```

4. Require local migrations 202612110001 through 202612110010. For a fresh empty instance only, apply pending migrations with `supabase migration up --local --workdir $wd` if necessary. Never reset. Review all public tables for RLS (historical 52/52) and verify zero unintended SECURITY DEFINER execute grants for anon or authenticated per the recovery guide.
5. Follow [package receipt and verification](DEV_TESTING.md#1-receive-and-validate-the-package) once in a private folder outside the repository (`DEV-HANDOVER-1218.tar.enc` or legacy `DEV-1217.json.gpg`). Return here after extracting the verified setup files.

6. Review the synthetic seller tax settings, return policy, categories, products, variants and tax rules. Use a private local PostgreSQL connection with interactive password entry. On the new database only, run the following from the private folder containing `dev-private`. Confirm the target and verify seeded products and variants. Never import owner identities.

```powershell
$files = (0..7 + 10) | ForEach-Object { '-f', "./dev-private/seeds/approved-$_.sql" }
psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -W -v ON_ERROR_STOP=1 --single-transaction @files
```

The full recovery archive is owner-only. For disaster recovery, restore reviewed globals on a separate compatible empty instance, then the custom dump with pg_restore --exit-on-error --no-owner. Immediately apply the companion function ACL SQL with ON_ERROR_STOP. Recheck migrations, RLS, role grants and record counts before connecting clients. The full SQL is an alternative export. Never apply both. On failure leave the original untouched and isolate the failed restore.

## Configure and run

Return to the clone root. Use [ENVIRONMENT.md](ENVIRONMENT.md). Create ignored backend/.env with HOST=127.0.0.1, PORT=5000, CORS_ORIGINS=http://localhost:5173,http://localhost:5174 and SUPABASE_URL=http://127.0.0.1:54321. Get both Supabase keys from the new local stack privately via supabase status --workdir $wd. Keep output out of logs. Add the two values from backend-local.env or generate independent random secrets locally. Match SELLER_STATE, SELLER_GSTIN and GST_TAX_INCLUSIVE to the synthetic seller fixture. Leave external services disconnected.

Create .env.development.local under each frontend with VITE_API_BASE_URL=http://localhost:5000/api/v1, VITE_CUSTOMER_APP_URL=http://localhost:5173 and VITE_ADMIN_APP_URL=http://localhost:5174, one entry per line. Set VITE_ENABLE_PREVIEW_DEMO and VITE_ENABLE_V1_1_FEATURES to false. Set VITE_ADMIN_USE_FIXTURES=false on Admin and VITE_CASHFREE_ENV=sandbox on Customer. Check git status before and after setup. Never stage environment files.

Run each line in a separate terminal from the repository root.

```powershell
npm --prefix backend run dev
node apps/customer/node_modules/vite/bin/vite.js apps/customer --host localhost --port 5173 --strictPort
node apps/admin/node_modules/vite/bin/vite.js apps/admin --host localhost --port 5174 --strictPort
```

## Live checks after authorization

Use the [automated browser checks and practical test cases](DEV_TESTING.md) after the following initial smoke test.

Run this automated read-only smoke check in PowerShell with the stack healthy. It fails on a non-200 response or invalid JSON. The previous full Phase 10 harness depends on private machine state and privileged accounts. Do not copy it into the repository. The smoke check covers only public endpoints.

```powershell
foreach ($route in 'health','products?q=tee') {
  $result = Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:5000/api/v1/$route" -TimeoutSec 10
  if ($result.StatusCode -ne 200) { throw "Failed $route" }
  $result.Content | ConvertFrom-Json -ErrorAction Stop | Out-Null
  Write-Output "PASS $route"
}
```

**Authorized Dev test admin account (`MANAGER`):** Windows DPAPI credentials (`*.dpapi`) are bound to the originating Windows user profile and cannot be decrypted on Dev's machine. To avoid sharing `OWNER` access, Vishal has reconciled and verified a limited-permission `MANAGER` test account (`adm-dev-01`, email `dev.local@videya.test`) on the reference local stack (`login=200`, `finance=200`, `GET /admin/staff=403`, `logout=200`, `postLogout=401`). When Dev initializes a fresh local Supabase instance on his own machine, obtain the `dev-test-account.json` password from the privately transferred `DEV-HANDOVER-1218.tar.enc` archive (decryption passphrase shared out-of-band), provision `dev.local@videya.test` in local Supabase Auth (`auth.admin.createUser` with `email_confirm: true` and `app_metadata: { "app_role": "MANAGER" }`), insert the matching `adm-dev-01` row (`role = 'MANAGER'`, `active = true`) into `public.admin_staff`, and rotate/revoke after QA. Reserve `OWNER` exclusively for Vishal.

| Phase 10 practical matrix | Expected outcome |
|---|---|
| Public search and home | Query filters products. Ready, Lookbook, Winterwear and Releases retain order. |
| Protected routes | Guests denied. Customer cannot enter Admin. |
| Cart | Guest selection, variant, quantity, sign-in sync and reload agree with server. |
| Profile and address | Synthetic changes persist only for the correct customer. |
| Quote and checkout | GST and totals match server. Stop before placing orders. |
| Media | Missing provider is handled without uploading. |
| Customer isolation | Second synthetic session cannot read first account data. |
| Logout | Protected access expires in the signed-out browser. |
| Admin | Check assigned routes and denied actions. OWNER separately verifies 17 routes, security and finance. |
| Responsive | Use browser emulation at 320, 390, 768, 1024 and 1440 px. Verify controls, drawers and focus. |

Record commit, role, viewport, expected and observed behavior and redacted errors. Cart sync timeouts around 4–5 seconds can leave ambiguous writes. Reconcile server quantity before retry. Rapid Admin reloads can trigger 429 and login redirection. Wait for the rate window. Report both without weakening limits.

## Release gates

- Cashfree stays on hold. No payment, webhook or refund lifecycle is certified.
- Shiprocket requires an authorized API user and pickup configuration. No isolated Lite sandbox confirmed. Do not create shipments.
- Cloudinary uploads require approved isolated media credentials. MSG91 requires DLT sender and template approval for OTP and order messaging. Resend needs a verified sending domain, DNS review (SPF, DKIM, DMARC) and restricted key for invoice delivery. No customer notifications.
- Review outstanding outbox schema with Sadar before notification testing. Migrations end at 0010. Rehearse isolated restore and ACL checks, run fresh live role and E2E tests, then obtain owner sign-off for staging and a separate production decision. No deployment is authorized here.
