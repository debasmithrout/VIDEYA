# ==============================================================================
# VIDEYA — Stage 4 Multi-Connection Concurrency Verification Suite
# File: supabase/tests/04_phase5_concurrency_test.ps1
#
# Runs genuine parallel PostgreSQL client sessions (via Start-Job + psql.exe)
# against committed temporary fixtures in an isolated database, then removes
# all temporary fixtures.
#
# Tests:
#   1. Simultaneous pre-order allocation race (2 sessions x qty=3 on limit=5).
#   2. Simultaneous cross-variant adjust_variant_stock_atomic with identical
#      idempotency_key (ensures global uniqueness holds under race).
#   3. Simultaneous same-variant stock decrement race (5 -> -3 vs -3).
#   4. Simultaneous active shipment insertion race & unlinked refund race.
# ==============================================================================

param(
  [Parameter(Mandatory = $true)]
  [string]$PsqlPath,
  [Parameter(Mandatory = $true)]
  [string]$ConnString
)

$ErrorActionPreference = 'Stop'

function Invoke-PsqlScalar {
  param([string]$Sql)
  $out = & $PsqlPath $ConnString -X -A -t -v ON_ERROR_STOP=1 -c $Sql 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "psql failed ($LASTEXITCODE): $($out -join "`n")"
  }
  return ($out -join "`n").Trim()
}

function Invoke-ParallelSqlPair {
  param(
    [string]$SqlA,
    [string]$SqlB
  )
  # Wait ~1.5s from now so both PowerShell Start-Job hosts and psql clients
  # connect cleanly and execute their target statement at the exact same instant.
  $startAt = Invoke-PsqlScalar "SELECT (clock_timestamp() + interval '1500 milliseconds')::text;"

  $wrappedA = "SELECT pg_sleep(GREATEST(0, EXTRACT(EPOCH FROM ('$startAt'::timestamptz - clock_timestamp())))); $SqlA"
  $wrappedB = "SELECT pg_sleep(GREATEST(0, EXTRACT(EPOCH FROM ('$startAt'::timestamptz - clock_timestamp())))); $SqlB"

  $jobA = Start-Job -ScriptBlock {
    param($psql, $conn, $sql)
    $lines = & $psql $conn -X -A -t -v ON_ERROR_STOP=1 -c $sql 2>&1 | ForEach-Object { "$_" }
    $code = [int]$LASTEXITCODE
    [pscustomobject]@{ Code = $code; Output = [string]($lines -join "`n") }
  } -ArgumentList $PsqlPath, $ConnString, $wrappedA

  $jobB = Start-Job -ScriptBlock {
    param($psql, $conn, $sql)
    $lines = & $psql $conn -X -A -t -v ON_ERROR_STOP=1 -c $sql 2>&1 | ForEach-Object { "$_" }
    $code = [int]$LASTEXITCODE
    [pscustomobject]@{ Code = $code; Output = [string]($lines -join "`n") }
  } -ArgumentList $PsqlPath, $ConnString, $wrappedB

  $null = Wait-Job -Job @($jobA, $jobB)
  $resA = Receive-Job -Job $jobA
  $resB = Receive-Job -Job $jobB
  Remove-Job -Job @($jobA, $jobB) -Force
  return @($resA, $resB)
}

$runTag = [guid]::NewGuid().ToString('N').Substring(0, 8)
$custId = '88888888-0000-4000-8000-000000000001'
$authId = 'bbbbbbbb-0000-4000-8000-000000000001'
$prodId = "conc-prod-$runTag"
$varA   = "conc-varA-$runTag"
$varB   = "conc-varB-$runTag"
$poId   = [guid]::NewGuid().ToString()
$ordId  = [guid]::NewGuid().ToString()
$idemKey = "conc-idem-$runTag"

try {
  # Seed committed concurrency fixtures
  Invoke-PsqlScalar @"
INSERT INTO auth.users (id, email)
VALUES ('$authId', 'conc-$runTag@videya.test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.customers (id, auth_user_id, full_name, email, mobile, accepted_terms_at)
VALUES ('$custId', '$authId', 'Concurrency User', 'conc-$runTag@videya.test', '+919899$runTag', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, slug, name, sort_order, active)
VALUES ('cat-conc-outer', 'outerwear', 'Outerwear', 1, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.products (
  id, slug, sku_prefix, title, subtitle, fabric_spec, category, price_inr, status
) VALUES (
  '$prodId', 'conc-slug-$runTag', 'CONC-$runTag', 'Concurrency Coat', 'Test', 'Wool', 'outerwear', 9000, 'published'
);

INSERT INTO public.product_variants (
  id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
) VALUES
  ('$varA', '$prodId', 'CONC-A-$runTag', 'M', 'Black', '#000000', 5, 2, true),
  ('$varB', '$prodId', 'CONC-B-$runTag', 'L', 'Navy', '#001133', 10, 2, true);

INSERT INTO public.pre_order_campaigns (
  id, product_id, product_name, sku_prefix, pre_order_price_inr,
  open_date_ist, close_date_ist, estimated_dispatch_date_ist,
  max_quantity_limit, enabled, status
) VALUES (
  '$poId', '$prodId', 'Concurrent Drop', 'CONC-PO-$runTag', 9000,
  now() - interval '1 hour', now() + interval '1 day', now() + interval '7 days',
  5, true, 'Open'
);

INSERT INTO public.orders (
  id, order_number, gateway_order_ref, customer_id, order_status, payment_status,
  payment_method, estimated_delivery_text, expires_at, reservation_status
) VALUES (
  '$ordId', 'VDY-CONC-$runTag', 'gw-conc-$runTag', '$custId', 'confirmed', 'paid',
  'cashfree_online', '3-5 days', now() + interval '1 day', 'committed'
);
"@ | Out-Null

  # 1. Pre-order capacity race: two parallel allocations of qty=3 on limit=5
  $r1 = Invoke-ParallelSqlPair `
    -SqlA "SELECT public.reserve_preorder_allocation_atomic('$poId', 'PO-C1-$runTag', 'Alice', 'a@x.com', 'M', 3, now(), 'po-c1-$runTag');" `
    -SqlB "SELECT public.reserve_preorder_allocation_atomic('$poId', 'PO-C2-$runTag', 'Bob', 'b@x.com', 'L', 3, now(), 'po-c2-$runTag');"

  $ok1 = @($r1 | Where-Object { $_.Code -eq 0 }).Count
  $fail1 = @($r1 | Where-Object { $_.Code -ne 0 -and $_.Output -match 'preorder_capacity_exceeded' }).Count
  $poResQty = [int](Invoke-PsqlScalar "SELECT reserved_qty FROM public.pre_order_campaigns WHERE id = '$poId';")
  $varAStock = [int](Invoke-PsqlScalar "SELECT stock_qty FROM public.product_variants WHERE id = '$varA';")
  if ($ok1 -ne 1 -or $fail1 -ne 1 -or $poResQty -ne 3 -or $varAStock -ne 5) {
    throw "Concurrency Test 1 FAILED: ok=$ok1 fail=$fail1 poResQty=$poResQty varAStock=$varAStock outputs=$($r1.Output -join ' | ')"
  }
  Write-Output "PASS CONC [1/4]: Parallel pre-order capacity race serialized strictly (reserved_qty=3, stock_qty=5 untouched)."

  # 2. Cross-variant identical idempotency_key race
  $r2 = Invoke-ParallelSqlPair `
    -SqlA "SELECT public.adjust_variant_stock_atomic('$varA', NULL, 1, NULL, 'Concurrent idem A', 'ADMIN_ADJUSTMENT', '$idemKey', 'adm-owner-01', 'Owner', 'OWNER');" `
    -SqlB "SELECT public.adjust_variant_stock_atomic('$varB', NULL, 1, NULL, 'Concurrent idem B', 'ADMIN_ADJUSTMENT', '$idemKey', 'adm-owner-01', 'Owner', 'OWNER');"

  $ok2 = @($r2 | Where-Object { $_.Code -eq 0 }).Count
  $fail2 = @($r2 | Where-Object { $_.Code -ne 0 -and $_.Output -match 'idempotency_conflict|23505' }).Count
  $mvCnt2 = [int](Invoke-PsqlScalar "SELECT COUNT(*) FROM public.stock_movements WHERE idempotency_key = '$idemKey';")
  if ($ok2 -ne 1 -or $fail2 -ne 1 -or $mvCnt2 -ne 1) {
    throw "Concurrency Test 2 FAILED: ok=$ok2 fail=$fail2 mvCnt=$mvCnt2 outputs=$($r2.Output -join ' | ')"
  }
  Write-Output "PASS CONC [2/4]: Parallel cross-variant same idempotency_key enforced strictly (1 ok, 1 idempotency_conflict)."

  # 3. Same-variant negative-stock race (-4 twice starting from varB stock_qty <= 11; set explicitly to 5 first)
  Invoke-PsqlScalar "SELECT public.adjust_variant_stock_atomic('$varB', 5, NULL, NULL, 'Reset for stock race', 'ADMIN_ADJUSTMENT', NULL, 'adm-owner-01', 'Owner', 'OWNER');" | Out-Null
  $r3 = Invoke-ParallelSqlPair `
    -SqlA "SELECT public.adjust_variant_stock_atomic('$varB', NULL, -4, NULL, 'Race dec 1', 'DAMAGE_WRITEOFF', 'race-dec-1-$runTag', 'adm-owner-01', 'Owner', 'OWNER');" `
    -SqlB "SELECT public.adjust_variant_stock_atomic('$varB', NULL, -4, NULL, 'Race dec 2', 'DAMAGE_WRITEOFF', 'race-dec-2-$runTag', 'adm-owner-01', 'Owner', 'OWNER');"

  $ok3 = @($r3 | Where-Object { $_.Code -eq 0 }).Count
  $fail3 = @($r3 | Where-Object { $_.Code -ne 0 -and $_.Output -match 'negative_stock' }).Count
  $varBStock = [int](Invoke-PsqlScalar "SELECT stock_qty FROM public.product_variants WHERE id = '$varB';")
  if ($ok3 -ne 1 -or $fail3 -ne 1 -or $varBStock -ne 1) {
    throw "Concurrency Test 3 FAILED: ok=$ok3 fail=$fail3 varBStock=$varBStock outputs=$($r3.Output -join ' | ')"
  }
  Write-Output "PASS CONC [3/4]: Parallel same-variant decrement race prevented negative stock (1 ok -> qty=1, 1 negative_stock)."

  # 4. Parallel active shipment race & unlinked refund race
  $r4a = Invoke-ParallelSqlPair `
    -SqlA "INSERT INTO public.shipments (order_id, order_number, provider, provider_shipment_id, courier_name, awb_code, tracking_number, tracking_url, dispatch_status, delivery_status) VALUES ('$ordId', 'VDY-CONC-$runTag', 'shiprocket', 'SR-A', 'Delhivery', 'AWB-CA-$runTag', 'AWB-CA-$runTag', 'https://sr/1', 'manifested', 'not_shipped');" `
    -SqlB "INSERT INTO public.shipments (order_id, order_number, provider, provider_shipment_id, courier_name, awb_code, tracking_number, tracking_url, dispatch_status, delivery_status) VALUES ('$ordId', 'VDY-CONC-$runTag', 'shiprocket', 'SR-B', 'BlueDart', 'AWB-CB-$runTag', 'AWB-CB-$runTag', 'https://sr/2', 'manifested', 'not_shipped');"

  $ok4a = @($r4a | Where-Object { $_.Code -eq 0 }).Count
  $fail4a = @($r4a | Where-Object { $_.Code -ne 0 -and $_.Output -match 'duplicate key|23505|uq_shipments_one_active_per_order' }).Count

  $r4b = Invoke-ParallelSqlPair `
    -SqlA "INSERT INTO public.order_refunds (order_id, order_number, gateway_order_ref, refund_id, cf_payment_id, amount_paise, status, reason, initiated_by_admin_id) VALUES ('$ordId', 'VDY-CONC-$runTag', 'gw-conc-$runTag', 'RF-CA-$runTag', NULL, 500000, 'pending', 'Race 1', 'adm-owner-01');" `
    -SqlB "INSERT INTO public.order_refunds (order_id, order_number, gateway_order_ref, refund_id, cf_payment_id, amount_paise, status, reason, initiated_by_admin_id) VALUES ('$ordId', 'VDY-CONC-$runTag', 'gw-conc-$runTag', 'RF-CB-$runTag', NULL, 500000, 'pending', 'Race 2', 'adm-owner-01');"

  $ok4b = @($r4b | Where-Object { $_.Code -eq 0 }).Count
  $fail4b = @($r4b | Where-Object { $_.Code -ne 0 -and $_.Output -match 'duplicate key|23505|uq_order_refunds_active_order_unlinked' }).Count

  if ($ok4a -ne 1 -or $fail4a -ne 1 -or $ok4b -ne 1 -or $fail4b -ne 1) {
    throw "Concurrency Test 4 FAILED: shipment=($ok4a/$fail4a) refund=($ok4b/$fail4b)"
  }
  Write-Output "PASS CONC [4/4]: Parallel active shipment & unlinked refund uniqueness enforced strictly (1 ok, 1 23505 each)."
}
finally {
  # Best-effort cleanup of committed concurrency fixtures (stock_movements is append-only so skip DELETE on it if isolated temp DB)
  & $PsqlPath $ConnString -X -c @"
DELETE FROM public.order_refunds WHERE order_id = '$ordId';
DELETE FROM public.shipments WHERE order_id = '$ordId';
DELETE FROM public.orders WHERE id = '$ordId';
DELETE FROM public.pre_order_reservations WHERE pre_order_id = '$poId';
DELETE FROM public.pre_order_campaigns WHERE id = '$poId';
"@ *> $null
}
