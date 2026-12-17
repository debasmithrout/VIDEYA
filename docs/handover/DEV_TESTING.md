# Dev acceptance checklist

Dev tests and reports findings only. Leave application code, fixes, roles, security settings, deployments and provider configuration to the authorized owners. Use [setup instructions](README.md) on an isolated synthetic stack. This guide does not authorize startup on Vishal's PC.

## 1. Receive and validate the package

1. Vishal confirms Dev's identity privately. Send **only DEV-1217.json.gpg** via an approved access-controlled channel. Use a different authenticated channel for its unique password, such as a single-recipient vault share. Never send an owner recovery archive, key file, database dump, Windows profile material or a personal password.
2. From a second computer use a new private folder on an encrypted disk outside Git and sync roots. Compare the SHA-256 below with the sender's independently verified record. Use GnuPG 2.x on PATH with interactive password entry. No Windows profile import is required. Never pass a password on the command line.
3. Run the PowerShell block once in that folder. Stop on any failure. It writes the nine allowed files only. Protect these files like credentials. The seller identifier is a synthetic fixture for local quotes only.

```powershell
$ErrorActionPreference = 'Stop'
$file = 'DEV-1217.json.gpg'
$expected = 'ddd46709fe58d6ad087f1c10d2b9d144c1ba15c45405a0fb7166e7c400a5ba85'
if ((Get-FileHash -Algorithm SHA256 $file).Hash -ne $expected) { throw 'Checksum mismatch' }
if (Test-Path ./dev-private) { throw 'Use a fresh private directory' }
$raw = & gpg --no-symkey-cache --decrypt $file
if ($LASTEXITCODE -ne 0) { throw 'GPG integrity check failed' }
$bundle = ($raw -join '') | ConvertFrom-Json
$names = @('backend-local.env') + (0..7 | ForEach-Object { "approved-$_.sql" })
if (Compare-Object $names @($bundle.PSObject.Properties.Name) -CaseSensitive) { throw 'Unexpected manifest' }
$dest = New-Item -ItemType Directory -Path ./dev-private
foreach ($name in $names) {
  $bytes = [Convert]::FromBase64String($bundle.$name)
  if (!$bytes.Length) { throw 'Empty entry' }
  [IO.File]::WriteAllBytes((Join-Path $dest.FullName $name),$bytes)
}
Write-Output 'Integrity and nine-file manifest passed'
```

4. Return only hash match, GPG result, entry count and date to Vishal. Close the private shell. Follow setup step 6. The fragment supplies AUTH_COOKIE_SECRET and OTP_HASH_SECRET only. Get Supabase URL and both keys from Dev's own isolated instance. Use synthetic seller settings from approved-0.sql. No existing user sessions, test logins or provider keys are included. Record ten migrations, successful seed transaction, visible catalog and quote result separately. Decryption alone does not establish working E2E access.

## 2. Automated local browser and API checks

After the stack is authorized, seeded and healthy, save the block as check.cjs in a new temporary QA directory outside the clone. Use Node 24 and an approved Playwright installation. If absent, run npm init -y, npm install --save-dev playwright and npx playwright install chromium there with approved registry access. Record the installed version and retain the local lockfile to reproduce with npm ci. Run node check.cjs. No account, external traffic, writes or payments are needed. A nonzero exit requires investigation. Missing local assets or an empty seed are setup issues to report.

```js
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const shop = 'http://localhost:5173'
const admin = 'http://localhost:5174'
const api = 'http://localhost:5000/api/v1'
const allowed = new Set([shop, admin, new URL(api).origin])
async function run() {
  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block' })
    await ctx.route('**/*', route => {
      const req = route.request()
      return allowed.has(new URL(req.url()).origin) && ['GET','HEAD','OPTIONS'].includes(req.method())
        ? route.continue() : route.abort()
    })
    const page = await ctx.newPage()
    async function read(path, status = 200) {
      const res = await ctx.request.get(api + path, { maxRedirects: 0, timeout: 10000 })
      assert.equal(res.status(), status, path)
      if (status === 200) {
        const body = await res.json()
        assert.equal(body.success, true)
        return body.data
      }
    }
    await read('/health')
    const list = await read('/products')
    assert.ok(list.items.length)
    const slug = encodeURIComponent(list.items[0].slug)
    const detail = await read('/products/' + slug)
    assert.equal(detail.slug, list.items[0].slug)
    await read('/products/' + slug + '/variants')
    assert.ok(Array.isArray((await read('/products?q=tee')).items))
    await read('/cart', 401)
    for (const url of [shop + '/account', admin + '/']) {
      await page.goto(url)
      await page.waitForURL(u => u.origin === new URL(url).origin && u.pathname === '/login')
    }
    for (const [width,height] of [[320,640],[390,844],[844,390],[768,1024],[1440,900]]) {
      await page.setViewportSize({width,height})
      for (const path of ['/', '/collections/all', '/products/' + slug]) {
        await page.goto(shop + path)
        await page.locator('#root').getByRole('heading').first().waitFor({state:'visible'})
        assert.equal(new URL(page.url()).pathname, path)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path)
      }
      console.log('PASS',width,height)
    }
  } finally { await browser.close() }
}
run().catch(e => { console.error('Check failed', e.name, e.stack?.match(/check\.cjs:\d+/)?.[0]); process.exitCode = 1 })
```

This is a browser smoke test with anonymous access. It cannot certify signed-in flows, rendering quality or real devices. Perform the following checks separately and report blocked cases explicitly.

## 3. Practical test matrix

Use fresh profiles for guest, synthetic customers A and B and a separately authorized staff account. Keep providers disconnected. Use browser Network tools locally without exporting cookies, headers, payloads or HAR files.

| Case | Steps | Pass condition |
|---|---|---|
| Customer | Visit home, switch banner, inspect Lookbook, cancel a drag, choose an available variant, add once, search, open collection and product. | Four sections retain order, cancellation adds nothing, valid addition increments once and price and stock agree. |
| Checkout | Sign in as A, save a synthetic address, select it and request a quote. Reload and inspect totals. Stop before order submission. | Server quote, GST and quantities agree. Missing stock or required variants block invalid selection. |
| Access | Open account and Admin while signed out. Sign in as A and visit Admin. Switch to B in an isolated profile and inspect addresses, orders and cart. Log out and revisit protected screens. | No A data visible to B, no customer access to Admin and no usable protected data after logout. |
| Staff | Use only the assigned role. Open dashboard, an allowed list and an explicitly denied route such as /staff. Inspect denied requests if emitted. | Allowed reads work. Denied route discloses no data. Record UI guard and API 401/403 separately. No role edits, exports or mutations. |
| Responsive | Emulate 320, 360, 375, 390, 393, 412, 414, 430, 480, 600, 768, 820, 1024, 1280, 1440 and 1920 px. Include short landscape, 200% text and reduced height with an input focused. | Check navigation, search, variants, cart drawer, checkout and staff tables. No hidden CTAs, obstructed focus or accidental page overflow. Record device emulation separately. |

### Cart synchronization and timeout

1. With normal connectivity record A's initial quantity from GET /cart. In a clean guest session add one distinct available variant, then sign in as A. Count merge requests and compare UI, server and reload. Expect one net increment.
2. In a disposable synthetic session baseline a single add. With browser throttling set custom latency above 5 seconds, perform one cart read and one single add separately. Standard read timeout is 4 seconds and standard writes use 5 seconds. Some merge calls use 2.5 seconds. Record actual timings and whether a timeout occurred.
3. Restore normal networking, wait for in-flight activity to settle and read the cart again before any retry. Record initial, expected and observed quantity and request count. A timeout can follow a successful server write. Report any duplicate, lost update or stuck state. Never blindly retry.

### Admin rate limiting

Start with one authorized login and a successful dashboard load. Record dashboard request count. Reload manually up to three times in succession on the isolated stack. Stop immediately on 429 or a login redirect. Record route, time, status, Retry-After if supplied and whether the session remains valid after the indicated wait or configured rate window. Distinguish 401, 403 and 429. Do not loop, change limits or retry logins to induce an error. Report "not reproduced" if no 429 occurs.

## 4. Separate provider gates

| Provider | Blocked verification |
|---|---|
| Cashfree | Online payment, callback reconciliation, webhook and refund. On hold. |
| Shiprocket | Shipment creation, tracking events and returns. No live shipments. |
| Cloudinary | Signed upload, transformation and media removal. |
| MSG91 | OTP, recovery, order and delivery messaging with approved templates. |
| Resend | Invoice PDF delivery, sender identity and delivery outcomes. |

Leave these blocked until the owner separately approves an isolated test setup. No real payments, shipments or notifications.

Report one row per case with testing SHA, OS, browser version, role alias, viewport, time, steps, expected result, actual result, pass/fail/blocked, sanitized evidence and reproducibility. Report issues to Vishal. Do not change source or permissions.
