# ==============================================================================
# VIDEYA — Stage 6 Multi-Connection Concurrency Verification Suite
# File: supabase/tests/07_stage6_integrations_concurrency_test.ps1
#
# Runs genuine parallel PostgreSQL client sessions (via Start-Job + psql.exe)
# against committed temporary fixtures in an isolated database, verifying:
#   1. Canonical lock hierarchy (orders -> shipments -> delivery_otp_challenges)
#      with zero deadlocks (SQLSTATE 40P01) across concurrent Shiprocket
#      delivered webhook, verify_delivery_otp_atomic consume, and
#      issue_delivery_otp_atomic calls.
#   2. Concurrent reconcile_order_refund_settlement_atomic on two partial
#      captures + duplicate same-refund webhook race (exact cumulative refund
#      total & exact single settled=true + single replayed=true on duplicate).
#   3. Concurrent defer_outbox_event vs stale lease / re-claim (only active
#      lease succeeds; attempts stay unburned).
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

function Invoke-ParallelSqlTriple {
  param(
    [string]$SqlA,
    [string]$SqlB,
    [string]$SqlC
  )
  $startAt = Invoke-PsqlScalar "SELECT (clock_timestamp() + interval '1500 milliseconds')::text;"

  $wrapped = @($SqlA, $SqlB, $SqlC) | ForEach-Object {
    "SELECT pg_sleep(GREATEST(0, EXTRACT(EPOCH FROM ('$startAt'::timestamptz - clock_timestamp())))); $_"
  }

  $jobs = @()
  foreach ($sql in $wrapped) {
    $jobs += Start-Job -ScriptBlock {
      param($psql, $conn, $query)
      $lines = & $psql $conn -X -A -t -v ON_ERROR_STOP=1 -c $query 2>&1 | ForEach-Object { "$_" }
      $code = [int]$LASTEXITCODE
      [pscustomobject]@{ Code = $code; Output = [string]($lines -join "`n") }
    } -ArgumentList $PsqlPath, $ConnString, $sql
  }

  $null = Wait-Job -Job $jobs
  $results = @($jobs | ForEach-Object { Receive-Job -Job $_ })
  Remove-Job -Job $jobs -Force
  return $results
}

function Invoke-ParallelSqlPair {
  param(
    [string]$SqlA,
    [string]$SqlB
  )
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

$runTag   = [guid]::NewGuid().ToString('N').Substring(0, 8)
$authId   = [guid]::NewGuid().ToString()
$custId   = "cust-s6conc-$runTag"
$prodId   = "prod-s6conc-$runTag"
$varId    = "var-s6conc-$runTag"
$evtId    = [guid]::NewGuid().ToString()

# Seed committed concurrency fixtures
Invoke-PsqlScalar @"
INSERT INTO auth.users (id, email)
VALUES ('$authId', 's6conc-$runTag@videya.test');

INSERT INTO public.customers (id, auth_user_id, full_name, email, mobile, accepted_terms_at)
VALUES ('$custId', '$authId', 'Concurrent Client', 's6conc-$runTag@videya.test', '+919820008801', now());

INSERT INTO public.categories (id, slug, name, sort_order, active)
VALUES ('cat-s6conc-outerwear', 'outerwear', 'Outerwear', 1, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.products (
  id, slug, sku_prefix, title, subtitle, fabric_spec, category,
  collection_tags, price_inr, cost_price_inr, status, hsn_code, gst_rate_percent
) VALUES (
  '$prodId', 's6conc-coat-$runTag', 'VDY-S6C-$runTag', 'Conc Coat', 'Coat', 'Wool',
  'outerwear', ARRAY['aw26'], 5000, 2200, 'published', '62019300', 12.00
);

INSERT INTO public.product_variants (
  id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
) VALUES (
  '$varId', '$prodId', 'VDY-S6C-$runTag-M', 'M', 'Noir', '#111111', 20, 2, true
);
"@ | Out-Null

$ordOtpId = Invoke-PsqlScalar @"
SELECT (public.create_order_with_reservations(jsonb_build_object(
  'orderNumber', 'ORD-S6C-OTP-$runTag', 'gatewayOrderRef', 'gw-s6c-otp-$runTag',
  'customerId', '$custId', 'orderStatus', 'out_for_delivery', 'paymentStatus', 'pending', 'paymentMethod', 'cod',
  'estimatedDeliveryText', 'Today', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
  'shippingAddress', jsonb_build_object(
    'id', 'a1', 'fullName', 'Conc Client', 'mobileNumber', '9820008801',
    'houseFlatNumber', '1', 'streetArea', 'Bandra', 'city', 'Mumbai',
    'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
  ),
  'billing', jsonb_build_object(
    'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0,
    'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
    'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
    'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
    'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
    'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
  ),
  'items', jsonb_build_array(jsonb_build_object(
    'productId', '$prodId', 'variantId', '$varId', 'quantity', 1,
    'snapshot', jsonb_build_object(
      'slug', 's6conc-coat-$runTag', 'title', 'Conc Coat', 'subtitle', 'Coat',
      'sku', 'VDY-S6C-$runTag-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Noir', 'quantity', 1,
      'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
      'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'p1'
    )
  )),
  'timeline', jsonb_build_array()
))->>'id');
"@

Invoke-PsqlScalar @"
INSERT INTO public.shipments (
  id, order_id, order_number, provider, provider_shipment_id, awb_code, tracking_number,
  tracking_url, courier_name, dispatch_status, delivery_status
) VALUES (
  gen_random_uuid(), '$ordOtpId', 'ORD-S6C-OTP-$runTag', 'shiprocket', 'sr-c-$runTag', 'AWB-S6C-$runTag',
  'AWB-S6C-$runTag', 'https://shiprocket.co/tracking/AWB-S6C-$runTag', 'BlueDart', 'dispatched', 'out_for_delivery'
);
"@ | Out-Null

$chId = Invoke-PsqlScalar @"
SELECT (public.issue_delivery_otp_atomic(
  '$ordOtpId'::uuid, 'ORD-S6C-OTP-$runTag', '$custId', '+919820008801', 'hash-conc-$runTag', 3, now() + interval '1 hour'
))->>'id';
"@
# Mark order OTP-gated (`verification_pending`) and backdate sent_at > 60s for genuine contention
Invoke-PsqlScalar @"
UPDATE public.orders SET delivery_otp_status = 'verification_pending' WHERE id = '$ordOtpId';
UPDATE public.delivery_otp_challenges SET status = 'sent', sent_at = clock_timestamp() - interval '65 seconds' WHERE id = '$chId';
"@ | Out-Null

# 1a. Race: verify_delivery_otp_atomic (7-arg) vs Shiprocket delivered webhook under OTP gate
$raceOtpVsSr = Invoke-ParallelSqlPair `
  -SqlA "SELECT public.verify_delivery_otp_atomic('consume', '$chId'::uuid, 'consumed', now(), 'CourierConc', jsonb_build_object('outcome','verified'), jsonb_build_object('key','delivered','label','Delivered via OTP','status','completed','description','Delivered via OTP'));" `
  -SqlB "SELECT public.process_shiprocket_forward_webhook_atomic('AWB-S6C-$runTag', 'delivered', 'Mumbai', now(), 'sr-c-evt-$runTag', 'h-$runTag', jsonb_build_object('key','delivered','label','Delivered via SR','status','completed','description','Delivered via SR'));"

foreach ($r in $raceOtpVsSr) {
  if ($r.Output -match '40P01|deadlock detected') {
    throw "Deadlock detected in Concurrency 1a (OTP verify vs Shiprocket webhook): $($r.Output)"
  }
}

$ordState = Invoke-PsqlScalar "SELECT order_status || '|' || payment_status || '|' || delivery_otp_status FROM public.orders WHERE id = '$ordOtpId';"
$shipState = Invoke-PsqlScalar "SELECT delivery_status FROM public.shipments WHERE awb_code = 'AWB-S6C-$runTag';"
if ($ordState -ne 'delivered|paid|delivery_completed' -or $shipState -ne 'delivered') {
  throw "Expected final state delivered|paid|delivery_completed & delivered shipment, got ord=$ordState ship=$shipState outputs=$($raceOtpVsSr.Output -join ' | ')"
}
if ($raceOtpVsSr[0].Code -ne 0 -or $raceOtpVsSr[1].Code -ne 0 -or ($raceOtpVsSr[1].Output -notmatch 'delivery_otp_pending|stale_or_duplicate')) {
  throw "Expected OTP consume to succeed cleanly and Shiprocket webhook blocked/deduped cleanly, got A=$($raceOtpVsSr[0].Output) B=$($raceOtpVsSr[1].Output)"
}

# 1b. Three-way canonical lock-order stress on fresh OTP-gated order (issue + verify + webhook -> zero 40P01 deadlocks)
$ordOtpId2 = Invoke-PsqlScalar @"
SELECT (public.create_order_with_reservations(jsonb_build_object(
  'orderNumber', 'ORD-S6C-OTP2-$runTag', 'gatewayOrderRef', 'gw-s6c-otp2-$runTag',
  'customerId', '$custId', 'orderStatus', 'out_for_delivery', 'paymentStatus', 'pending', 'paymentMethod', 'cod',
  'estimatedDeliveryText', 'Today', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
  'shippingAddress', jsonb_build_object(
    'id', 'a1', 'fullName', 'Conc Client', 'mobileNumber', '9820008801',
    'houseFlatNumber', '1', 'streetArea', 'Bandra', 'city', 'Mumbai',
    'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
  ),
  'billing', jsonb_build_object(
    'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0,
    'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
    'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
    'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
    'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
    'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
  ),
  'items', jsonb_build_array(jsonb_build_object(
    'productId', '$prodId', 'variantId', '$varId', 'quantity', 1,
    'snapshot', jsonb_build_object(
      'slug', 's6conc-coat-$runTag', 'title', 'Conc Coat', 'subtitle', 'Coat',
      'sku', 'VDY-S6C-$runTag-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Noir', 'quantity', 1,
      'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
      'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'p1'
    )
  )),
  'timeline', jsonb_build_array()
))->>'id');
"@

Invoke-PsqlScalar @"
UPDATE public.orders SET delivery_otp_status = 'verification_pending' WHERE id = '$ordOtpId2';
INSERT INTO public.shipments (
  id, order_id, order_number, provider, provider_shipment_id, awb_code, tracking_number,
  tracking_url, courier_name, dispatch_status, delivery_status
) VALUES (
  gen_random_uuid(), '$ordOtpId2', 'ORD-S6C-OTP2-$runTag', 'shiprocket', 'sr-c2-$runTag', 'AWB-S6C2-$runTag',
  'AWB-S6C2-$runTag', 'https://shiprocket.co/tracking/AWB-S6C2-$runTag', 'BlueDart', 'dispatched', 'out_for_delivery'
);
"@ | Out-Null

$chId2 = Invoke-PsqlScalar "SELECT (public.issue_delivery_otp_atomic('$ordOtpId2'::uuid, 'ORD-S6C-OTP2-$runTag', '$custId', '+919820008801', 'hash-conc2a-$runTag', 3, now() + interval '1 hour'))->>'id';"
Invoke-PsqlScalar "UPDATE public.delivery_otp_challenges SET status = 'sent', sent_at = clock_timestamp() - interval '65 seconds' WHERE id = '$chId2';" | Out-Null

$race3 = Invoke-ParallelSqlTriple `
  -SqlA "SELECT public.verify_delivery_otp_atomic('consume', '$chId2'::uuid, 'consumed', now(), 'CourierConc', jsonb_build_object('outcome','verified'), jsonb_build_object('key','delivered','label','Delivered via OTP','status','completed','description','Delivered via OTP'));" `
  -SqlB "SELECT public.process_shiprocket_forward_webhook_atomic('AWB-S6C2-$runTag', 'delivered', 'Mumbai', now(), 'sr-c2-evt-$runTag', 'h2-$runTag', jsonb_build_object('key','delivered','label','Delivered via SR','status','completed','description','Delivered via SR'));" `
  -SqlC "SELECT public.issue_delivery_otp_atomic('$ordOtpId2'::uuid, 'ORD-S6C-OTP2-$runTag', '$custId', '+919820008801', 'hash-conc2b-$runTag', 3, now() + interval '1 hour');"

foreach ($r in $race3) {
  if ($r.Output -match '40P01|deadlock detected') {
    throw "Deadlock detected in Concurrency 1b (3-way delivery lock race): $($r.Output)"
  }
}

$ordState2 = Invoke-PsqlScalar "SELECT order_status || '|' || payment_status || '|' || delivery_otp_status FROM public.orders WHERE id = '$ordOtpId2';"
if ($ordState2 -ne 'delivered|paid|delivery_completed' -and $ordState2 -ne 'out_for_delivery|pending|verification_pending') {
  throw "Unexpected post-3-way state: $ordState2"
}
Write-Output "PASS [Concurrency 1/3]: OTP verify + Shiprocket delivered webhook + OTP re-issue completed with zero deadlocks ($ordState / 3-way=$ordState2)."

# 2. Duplicate same-refund settlement race: only 1 settled=true, 1 replayed=true + second capture -> cancelled|refunded
$ordRfId = Invoke-PsqlScalar @"
SELECT (public.create_order_with_reservations(jsonb_build_object(
  'orderNumber', 'ORD-S6C-RF-$runTag', 'gatewayOrderRef', 'gw-s6c-rf-$runTag',
  'customerId', '$custId', 'orderStatus', 'cancelled', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
  'estimatedDeliveryText', '3 days', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
  'shippingAddress', jsonb_build_object(
    'id', 'a1', 'fullName', 'Conc Client', 'mobileNumber', '9820008801',
    'houseFlatNumber', '1', 'streetArea', 'Bandra', 'city', 'Mumbai',
    'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
  ),
  'billing', jsonb_build_object(
    'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0,
    'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
    'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
    'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
    'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
    'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
  ),
  'items', jsonb_build_array(jsonb_build_object(
    'productId', '$prodId', 'variantId', '$varId', 'quantity', 1,
    'snapshot', jsonb_build_object(
      'slug', 's6conc-coat-$runTag', 'title', 'Conc Coat', 'subtitle', 'Coat',
      'sku', 'VDY-S6C-$runTag-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Noir', 'quantity', 1,
      'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
      'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'p1'
    )
  )),
  'timeline', jsonb_build_array()
))->>'id');
"@

Invoke-PsqlScalar @"
INSERT INTO public.payment_transactions (
  id, order_id, customer_id, provider, gateway_order_ref, cf_order_id, cf_payment_id, amount_paise, currency, status
) VALUES
  (gen_random_uuid(), '$ordRfId', '$custId', 'cashfree', 'gw-s6c-rf-$runTag', 'cfo-s6c', 'cfp-s6c-1', 250000, 'INR', 'paid'),
  (gen_random_uuid(), '$ordRfId', '$custId', 'cashfree', 'gw-s6c-rf-$runTag', 'cfo-s6c', 'cfp-s6c-2', 250000, 'INR', 'paid');

INSERT INTO public.order_refunds (
  id, order_id, order_number, gateway_order_ref, cf_payment_id, refund_id, amount_paise, reason, status, outbox_dedup_key, initiated_by_admin_id
) VALUES
  (gen_random_uuid(), '$ordRfId', 'ORD-S6C-RF-$runTag', 'gw-s6c-rf-$runTag', 'cfp-s6c-1', 'rf-s6c-1-$runTag', 250000, 'Cap 1', 'pending', 'od-s6c-1-$runTag', 'adm-owner-01'),
  (gen_random_uuid(), '$ordRfId', 'ORD-S6C-RF-$runTag', 'gw-s6c-rf-$runTag', 'cfp-s6c-2', 'rf-s6c-2-$runTag', 250000, 'Cap 2', 'pending', 'od-s6c-2-$runTag', 'adm-owner-01');
"@ | Out-Null

$rfDupRace = Invoke-ParallelSqlPair `
  -SqlA "SELECT (r->>'settled')::text || '|' || (r->>'replayed')::text FROM (SELECT public.reconcile_order_refund_settlement_atomic('rf-s6c-1-$runTag', 'gw-s6c-rf-$runTag', 'cfr-s6c-1', 'cfp-s6c-1', 'SUCCESS', 250000, now(), NULL) AS r) t;" `
  -SqlB "SELECT (r->>'settled')::text || '|' || (r->>'replayed')::text FROM (SELECT public.reconcile_order_refund_settlement_atomic('rf-s6c-1-$runTag', 'gw-s6c-rf-$runTag', 'cfr-s6c-1', 'cfp-s6c-1', 'SUCCESS', 250000, now(), NULL) AS r) t;"

if ($rfDupRace[0].Code -ne 0 -or $rfDupRace[1].Code -ne 0) {
  throw "Duplicate refund settlement race failed: A=$($rfDupRace[0].Output) B=$($rfDupRace[1].Output)"
}
$outs = @($rfDupRace[0].Output.Trim(), $rfDupRace[1].Output.Trim()) | Sort-Object
if ($outs[0] -ne 'false|true' -or $outs[1] -ne 'true|false') {
  throw "Expected exact 1 settled+false and 1 false+replayed, got $($outs -join ', ')"
}

$null = Invoke-PsqlScalar "SELECT public.reconcile_order_refund_settlement_atomic('rf-s6c-2-$runTag', 'gw-s6c-rf-$runTag', 'cfr-s6c-2', 'cfp-s6c-2', 'SUCCESS', 250000, now(), NULL);"
$rfOrderState = Invoke-PsqlScalar "SELECT order_status || '|' || payment_status FROM public.orders WHERE id = '$ordRfId';"
if ($rfOrderState -ne 'cancelled|refunded') {
  throw "Expected cancelled|refunded after multi-capture completion, got $rfOrderState"
}
Write-Output "PASS [Concurrency 2/3]: Multi-capture & duplicate refund webhook race serialized cleanly ($rfOrderState)."

# 3. Concurrent defer_outbox_event race (stale token vs live token)
Invoke-PsqlScalar @"
INSERT INTO public.outbox_events (
  id, aggregate_type, aggregate_id, event_type, dedup_key, payload, status, attempts, max_attempts, available_at
) VALUES (
  '$evtId', 'order', '$ordRfId', 'order_confirmed', 'dedup-s6conc-$runTag',
  jsonb_build_object('orderNumber', 'ORD-S6C'), 'pending', 0, 5, now() - interval '1 second'
);
"@ | Out-Null

$liveToken = Invoke-PsqlScalar "SELECT lease_token::text FROM public.claim_outbox_events_atomic(5, 60, now()) WHERE id = '$evtId';"
$staleToken = [guid]::NewGuid().ToString()

$deferRace = Invoke-ParallelSqlPair `
  -SqlA "SELECT public.defer_outbox_event('$evtId'::uuid, '$liveToken'::uuid, now() + interval '5 seconds');" `
  -SqlB "SELECT public.defer_outbox_event('$evtId'::uuid, '$staleToken'::uuid, now() + interval '5 seconds');"

$deferSorted = @($deferRace[0].Output.Trim(), $deferRace[1].Output.Trim()) | Sort-Object
if ($deferSorted[0] -ne 'f' -or $deferSorted[1] -ne 't') {
  throw "Expected exactly one true and one false for concurrent defer race, got $($deferSorted -join ', ')"
}
$evtState = Invoke-PsqlScalar "SELECT status || '|' || attempts::text || '|' || COALESCE(lease_token::text,'NONE') FROM public.outbox_events WHERE id = '$evtId';"
if ($evtState -ne 'pending|0|NONE') {
  throw "Expected pending|0|NONE after defer race, got $evtState"
}
Write-Output "PASS [Concurrency 3/3]: defer_outbox_event concurrent token fencing verified ($evtState)."
