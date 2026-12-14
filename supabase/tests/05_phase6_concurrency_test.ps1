# ==============================================================================
# VIDEYA — Stage 5 Multi-Connection Concurrency Verification Suite
# File: supabase/tests/05_phase6_concurrency_test.ps1
#
# Runs genuine parallel PostgreSQL client sessions (via Start-Job + psql.exe)
# against committed temporary fixtures in an isolated database, verifying
# serialization and zero deadlocks under real concurrency:
#   1. Concurrent return quantity allocation (2 sessions x qty=1 against
#      purchased_qty=2 with 1 unit already requested -> 1 succeeds, 1 rejected).
#   2. Concurrent return restock_return_items_atomic vs Stage 4
#      adjust_variant_stock_atomic using the same `return-restock:<retId>:<itemId>`
#      idempotency key (stock increments strictly once).
#   3. Concurrent initiate_return_refund_atomic for the same return (only 1
#      active refund succeeds; rival blocked with 23505 / conflict).
#   4. Concurrent issue_delivery_otp_atomic + verify_delivery_otp_atomic
#      (zero SQLSTATE 40P01 deadlocks, single active challenge & single consume).
#   5. Concurrent active product_reviews inserts on the same order_item_id
#      (exact 1 succeeds, 1 fails SQLSTATE 23505).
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

$runTag  = [guid]::NewGuid().ToString('N').Substring(0, 8)
$custId  = "cust-p6conc-$runTag"
$authId  = [guid]::NewGuid().ToString()
$admId   = 'adm-p6conc-01'
$admAuth = [guid]::NewGuid().ToString()
$prodId  = "p6conc-prod-$runTag"
$varId   = "p6conc-var-$runTag"
$ordId   = [guid]::NewGuid().ToString()
$ordOtp  = [guid]::NewGuid().ToString()
$oiId    = ''
$retRstId = [guid]::NewGuid().ToString()
$retRstItemId = [guid]::NewGuid().ToString()
$retRfId  = [guid]::NewGuid().ToString()
$chId     = ''

# Seed committed concurrency fixtures
Invoke-PsqlScalar @"
INSERT INTO auth.users (id, email)
VALUES
  ('$authId', 'p6conc-$runTag@videya.test'),
  ('$admAuth', 'adm-p6conc-$runTag@videya.test');

INSERT INTO public.customers (id, auth_user_id, full_name, email, mobile, accepted_terms_at)
VALUES ('$custId', '$authId', 'Stage5 Conc Buyer', 'p6conc-$runTag@videya.test', '+919898$runTag', now());

INSERT INTO public.admin_staff (id, auth_user_id, name, email, role, active)
VALUES ('$admId', '$admAuth', 'Stage5 Conc Admin', 'adm-p6conc-$runTag@videya.test', 'OWNER', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, slug, name, sort_order, active)
VALUES ('cat-p6conc-outer', 'outerwear', 'Outerwear', 1, true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.products (
  id, slug, sku_prefix, title, subtitle, fabric_spec, category, price_inr, status
) VALUES (
  '$prodId', 'p6conc-slug-$runTag', 'P6C-$runTag', 'Concurrency Overcoat', 'Test', 'Wool', 'outerwear', 5000, 'published'
);

INSERT INTO public.product_variants (
  id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
) VALUES (
  '$varId', '$prodId', 'P6C-VAR-$runTag', 'M', 'Black', '#000000', 10, 2, true
);
"@ | Out-Null

# Create delivered order (qty=2, stock 10 -> 8) with already 1 return item (remaining=1)
$ordJson = Invoke-PsqlScalar @"
SELECT public.create_order_with_reservations(jsonb_build_object(
  'orderNumber', 'VDY-P6C-$runTag', 'gatewayOrderRef', 'gw-p6c-$runTag',
  'customerId', '$custId', 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
  'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
  'shippingAddress', jsonb_build_object(
    'id', 'a1', 'fullName', 'Stage5 Conc Buyer', 'mobileNumber', '9898989898',
    'houseFlatNumber', '1', 'streetArea', 'Road', 'city', 'Mumbai',
    'state', 'Maharashtra', 'pinCode', '400001', 'country', 'India', 'addressType', 'Home', 'isDefault', true
  ),
  'billing', jsonb_build_object(
    'currency', 'INR', 'productSubtotalPaise', 1000000, 'productDiscountPaise', 0,
    'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
    'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 892857,
    'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
    'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
    'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 1000000, 'finalPayableInr', 10000
  ),
  'items', jsonb_build_array(jsonb_build_object(
    'productId', '$prodId', 'variantId', '$varId', 'quantity', 2,
    'snapshot', jsonb_build_object(
      'slug', 'p6conc-slug-$runTag', 'title', 'Concurrency Overcoat', 'subtitle', 'Test',
      'sku', 'P6C-VAR-$runTag', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Black',
      'quantity', 2, 'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0,
      'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1000000, 'gstRatePercent', 12,
      'taxableAmountPaise', 892857, 'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0,
      'totalTaxPaise', 107143, 'lineTotalWithTaxPaise', 1000000, 'publicId', 'front'
    )
  )),
  'timeline', '[]'::jsonb
))->>'id';
"@
$ordId = $ordJson.Trim()
$oiId = Invoke-PsqlScalar "SELECT id::text FROM public.order_items WHERE order_id = '$ordId' LIMIT 1;"

# Pre-create 1st return claiming 1 of 2 units (leaving exact final unit=1)
Invoke-PsqlScalar @"
SELECT public.create_return_request_atomic(jsonb_build_object(
  'returnNumber', 'RET-P6C-INIT-$runTag', 'orderId', '$ordId', 'orderNumber', 'VDY-P6C-$runTag',
  'customerId', '$custId', 'customerName', 'Stage5 Conc Buyer', 'requestType', 'return', 'reason', 'size_fit',
  'customerNote', 'Initial 1 of 2', 'evidenceUrls', '[]'::jsonb,
  'items', jsonb_build_array(jsonb_build_object('orderItemId', '$oiId', 'requestedQty', 1)),
  'initialEvent', jsonb_build_object(
    'id', 'ret-ev-init', 'timestampIst', now()::text, 'status', 'Requested',
    'actorType', 'customer', 'actorId', '$custId', 'actorName', 'Buyer', 'note', 'Req 1'
  )
));
"@ | Out-Null

# 1. Concurrent return quantity allocation for the last available unit (2 sessions x qty=1)
$sqlRetA = "SELECT public.create_return_request_atomic(jsonb_build_object('returnNumber', 'RET-P6C-A-$runTag', 'orderId', '$ordId', 'orderNumber', 'VDY-P6C-$runTag', 'customerId', '$custId', 'customerName', 'Buyer', 'requestType', 'return', 'reason', 'size_fit', 'customerNote', 'Race A', 'evidenceUrls', '[]'::jsonb, 'items', jsonb_build_array(jsonb_build_object('orderItemId', '$oiId', 'requestedQty', 1)), 'initialEvent', jsonb_build_object('id', 'ret-ev-a', 'timestampIst', now()::text, 'status', 'Requested', 'actorType', 'customer', 'actorId', '$custId', 'actorName', 'Buyer', 'note', 'Race A')));"
$sqlRetB = "SELECT public.create_return_request_atomic(jsonb_build_object('returnNumber', 'RET-P6C-B-$runTag', 'orderId', '$ordId', 'orderNumber', 'VDY-P6C-$runTag', 'customerId', '$custId', 'customerName', 'Buyer', 'requestType', 'return', 'reason', 'size_fit', 'customerNote', 'Race B', 'evidenceUrls', '[]'::jsonb, 'items', jsonb_build_array(jsonb_build_object('orderItemId', '$oiId', 'requestedQty', 1)), 'initialEvent', jsonb_build_object('id', 'ret-ev-b', 'timestampIst', now()::text, 'status', 'Requested', 'actorType', 'customer', 'actorId', '$custId', 'actorName', 'Buyer', 'note', 'Race B')));"

$r1 = Invoke-ParallelSqlPair -SqlA $sqlRetA -SqlB $sqlRetB
$ok1 = @($r1 | Where-Object { $_.Code -eq 0 }).Count
$fail1 = @($r1 | Where-Object { $_.Code -ne 0 -and $_.Output -match 'return_quantity_exceeded' }).Count
if ($ok1 -ne 1 -or $fail1 -ne 1) {
  throw "Stage 5 Concurrency Test 1 FAILED: ok=$ok1 fail=$fail1 outputs=$($r1.Output -join ' | ')"
}
Write-Output "PASS P6-CONC [1/5]: Concurrent return quantity allocation serialized strictly (1 succeeded, 1 return_quantity_exceeded)."

# 2. Concurrent restock_return_items_atomic vs Stage 4 adjust_variant_stock_atomic using identical key
Invoke-PsqlScalar @"
INSERT INTO public.return_requests (
  id, return_number, order_id, order_number, customer_id, customer_name, request_type, reason, status
) VALUES (
  '$retRstId', 'RET-P6C-RST-$runTag', '$ordId', 'VDY-P6C-$runTag', '$custId', 'Buyer', 'return', 'changed_mind', 'Inspection Passed'
);
INSERT INTO public.return_items (
  id, return_id, order_item_id, product_id, variant_id, sku, title, size, color_name, category,
  purchased_qty, requested_qty, approved_qty, received_qty, restockable_passed_qty, condition_grade,
  line_total_with_tax_paise, taxable_amount_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise
) VALUES (
  '$retRstItemId', '$retRstId', '$oiId', '$prodId', '$varId', 'P6C-VAR-$runTag', 'Concurrency Overcoat', 'M', 'Black', 'outerwear',
  2, 1, 1, 1, 1, 'seal_intact', 1000000, 892857, 53571, 53572, 0, 107143
);
"@ | Out-Null

$rstKey = "return-restock:$retRstId`:$retRstItemId"
$stockBefore = [int](Invoke-PsqlScalar "SELECT stock_qty FROM public.product_variants WHERE id = '$varId';")
$sqlRstA = "SELECT public.adjust_variant_stock_atomic('$varId', NULL, 1, NULL, 'Return restock', 'RESTOCK', '$rstKey', '$admId', 'Admin', 'OWNER');"
$sqlRstB = "SELECT public.restock_return_items_atomic('$retRstId', now(), jsonb_build_object('id', 'ret-ev-rst', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', '$admId', 'actorName', 'Admin', 'note', 'Concurrent restock'));"

$r2 = Invoke-ParallelSqlPair -SqlA $sqlRstA -SqlB $sqlRstB
$ok2 = @($r2 | Where-Object { $_.Code -eq 0 }).Count
$stockAfter = [int](Invoke-PsqlScalar "SELECT stock_qty FROM public.product_variants WHERE id = '$varId';")
$mvCount = [int](Invoke-PsqlScalar "SELECT COUNT(*) FROM public.stock_movements WHERE idempotency_key = '$rstKey';")
if ($ok2 -ne 2 -or $stockAfter -ne ($stockBefore + 1) -or $mvCount -ne 1) {
  throw "Stage 5 Concurrency Test 2 FAILED: ok=$ok2 stockBefore=$stockBefore stockAfter=$stockAfter mvCount=$mvCount outputs=$($r2.Output -join ' | ')"
}
Write-Output "PASS P6-CONC [2/5]: Concurrent restock_return_items_atomic & adjust_variant_stock_atomic incremented stock strictly once ($stockBefore -> $stockAfter)."

# 3. Concurrent initiate_return_refund_atomic for the same return
Invoke-PsqlScalar @"
INSERT INTO public.return_requests (
  id, return_number, order_id, order_number, customer_id, customer_name, request_type, reason, status
) VALUES (
  '$retRfId', 'RET-P6C-RF-$runTag', '$ordId', 'VDY-P6C-$runTag', '$custId', 'Buyer', 'return', 'size_fit', 'Inspection Passed'
);
"@ | Out-Null

$sqlRfA = "SELECT public.initiate_return_refund_atomic('$retRfId', 'Refund Pending', jsonb_build_object('id', gen_random_uuid()::text, 'orderId', '$ordId', 'refundId', 'RET-RFND-CA-$runTag', 'productRefundPaise', 400000, 'gstReversalPaise', 42857, 'shippingRefundPaise', 0, 'totalRefundPaise', 400000, 'status', 'pending', 'initiatedByAdminId', '$admId', 'createdAtIst', now()::text), jsonb_build_object('id', 'ev-rfa', 'timestampIst', now()::text, 'status', 'Refund Pending', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree', 'note', 'A'));"
$sqlRfB = "SELECT public.initiate_return_refund_atomic('$retRfId', 'Refund Pending', jsonb_build_object('id', gen_random_uuid()::text, 'orderId', '$ordId', 'refundId', 'RET-RFND-CB-$runTag', 'productRefundPaise', 400000, 'gstReversalPaise', 42857, 'shippingRefundPaise', 0, 'totalRefundPaise', 400000, 'status', 'pending', 'initiatedByAdminId', '$admId', 'createdAtIst', now()::text), jsonb_build_object('id', 'ev-rfb', 'timestampIst', now()::text, 'status', 'Refund Pending', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree', 'note', 'B'));"

$r3 = Invoke-ParallelSqlPair -SqlA $sqlRfA -SqlB $sqlRfB
$ok3 = @($r3 | Where-Object { $_.Code -eq 0 }).Count
$fail3 = @($r3 | Where-Object { $_.Code -ne 0 -and $_.Output -match '23505|refund_conflict|invalid_return_transition' }).Count
$rfCnt = [int](Invoke-PsqlScalar "SELECT COUNT(*) FROM public.return_refunds WHERE return_id = '$retRfId' AND status IN ('pending','completed');")
if ($ok3 -ne 1 -or $fail3 -ne 1 -or $rfCnt -ne 1) {
  throw "Stage 5 Concurrency Test 3 FAILED: ok=$ok3 fail=$fail3 rfCnt=$rfCnt outputs=$($r3.Output -join ' | ')"
}
Write-Output "PASS P6-CONC [3/5]: Concurrent return refund initiation strictly allowed 1 active refund (23505/conflict blocked rival)."

# 4. Concurrent Delivery OTP issuance & verification (zero 40P01 deadlocks, no duplicate consume)
$ordOtp = Invoke-PsqlScalar @"
SELECT public.create_order_with_reservations(jsonb_build_object(
  'orderNumber', 'VDY-P6C-OTP-$runTag', 'gatewayOrderRef', 'gw-p6c-otp-$runTag',
  'customerId', '$custId', 'orderStatus', 'out_for_delivery', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
  'estimatedDeliveryText', 'OFD', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
  'shippingAddress', jsonb_build_object(
    'id', 'a1', 'fullName', 'Buyer', 'mobileNumber', '9898989898', 'houseFlatNumber', '1',
    'streetArea', 'Road', 'city', 'Mumbai', 'state', 'Maharashtra', 'pinCode', '400001', 'country', 'India', 'addressType', 'Home', 'isDefault', true
  ),
  'billing', jsonb_build_object(
    'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
    'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
    'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
    'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5',
    'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
  ),
  'items', jsonb_build_array(jsonb_build_object(
    'productId', '$prodId', 'variantId', '$varId', 'quantity', 1,
    'snapshot', jsonb_build_object(
      'slug', 'p6conc-slug-$runTag', 'title', 'Concurrency Overcoat', 'subtitle', 'Test',
      'sku', 'P6C-VAR-$runTag', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Black', 'quantity', 1,
      'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
      'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429, 'cgstPaise', 26785,
      'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'front'
    )
  )),
  'timeline', '[]'::jsonb
))->>'id';
"@
$chId = Invoke-PsqlScalar "SELECT (public.issue_delivery_otp_atomic('$ordOtp', 'VDY-P6C-OTP-$runTag', '$custId', '9898989898', 'hmac_init', 5, now() + interval '1 hour'))->>'id';"
# Backdate sent_at > 60s so issue_delivery_otp_atomic races legitimately with verify_delivery_otp_atomic
Invoke-PsqlScalar "UPDATE public.delivery_otp_challenges SET status = 'sent', sent_at = clock_timestamp() - interval '65 seconds' WHERE id = '$chId';" | Out-Null

$sqlOtpIssue = "SELECT public.issue_delivery_otp_atomic('$ordOtp', 'VDY-P6C-OTP-$runTag', '$custId', '9898989898', 'hmac_race_new', 5, now() + interval '1 hour');"
$sqlOtpVerify = "SELECT public.verify_delivery_otp_atomic('consume', '$chId', 'consumed', now(), 'Courier A', jsonb_build_object('orderId', '$ordOtp', 'challengeId', '$chId', 'outcome', 'verified', 'courierActor', 'Courier A', 'occurredAtIst', now()::text));"

$r4a = Invoke-ParallelSqlPair -SqlA $sqlOtpIssue -SqlB $sqlOtpVerify
$deadlocks4a = @($r4a | Where-Object { $_.Output -match '40P01|deadlock detected' }).Count
$activeOtpCnt = [int](Invoke-PsqlScalar "SELECT COUNT(*) FROM public.delivery_otp_challenges WHERE order_id = '$ordOtp' AND status IN ('generated','sent');")
if ($deadlocks4a -ne 0 -or $activeOtpCnt -gt 1) {
  throw "Stage 5 Concurrency Test 4a FAILED: deadlocks=$deadlocks4a activeOtpCnt=$activeOtpCnt outputs=$($r4a.Output -join ' | ')"
}

# Now issue fresh challenge and race two simultaneous consumes -> strictly 1 consumed=true
Invoke-PsqlScalar "UPDATE public.delivery_otp_challenges SET sent_at = clock_timestamp() - interval '70 seconds' WHERE order_id = '$ordOtp';" | Out-Null
$chId2 = Invoke-PsqlScalar "SELECT (public.issue_delivery_otp_atomic('$ordOtp', 'VDY-P6C-OTP-$runTag', '$custId', '9898989898', 'hmac_dual_cons', 5, now() + interval '1 hour'))->>'id';"
$sqlConsA = "SELECT (public.verify_delivery_otp_atomic('consume', '$chId2', 'consumed', now(), 'Rider 1', jsonb_build_object('orderId', '$ordOtp', 'challengeId', '$chId2', 'outcome', 'verified', 'courierActor', 'Rider 1', 'occurredAtIst', now()::text)))->>'consumed';"
$sqlConsB = "SELECT (public.verify_delivery_otp_atomic('consume', '$chId2', 'consumed', now(), 'Rider 2', jsonb_build_object('orderId', '$ordOtp', 'challengeId', '$chId2', 'outcome', 'verified', 'courierActor', 'Rider 2', 'occurredAtIst', now()::text)))->>'consumed';"

$r4b = Invoke-ParallelSqlPair -SqlA $sqlConsA -SqlB $sqlConsB
$trueCount = @($r4b | Where-Object { $_.Code -eq 0 -and $_.Output.Trim() -eq 'true' }).Count
$falseCount = @($r4b | Where-Object { $_.Code -eq 0 -and $_.Output.Trim() -eq 'false' }).Count
if ($trueCount -ne 1 -or $falseCount -ne 1) {
  throw "Stage 5 Concurrency Test 4b FAILED: true=$trueCount false=$falseCount outputs=$($r4b.Output -join ' | ')"
}
Write-Output "PASS P6-CONC [4/5]: Concurrent OTP issue+verify had 0 deadlocks & concurrent consume yielded exactly 1 true + 1 false replay."

# 5. Concurrent active product_reviews inserts on one order_item_id
$sqlRevA = "INSERT INTO public.product_reviews (id, customer_id, customer_display_name, customer_email, order_id, order_number, order_item_id, purchase_date_ist, product_id, product_slug, product_title, product_sku, product_category, product_image_public_id, purchased_size, purchased_color, rating, comment) VALUES (gen_random_uuid(), '$custId', 'Buyer', 'p6conc-$runTag@videya.test', '$ordId', 'VDY-P6C-$runTag', '$oiId', now(), '$prodId', 'p6conc-slug-$runTag', 'Concurrency Overcoat', 'P6C-VAR-$runTag', 'outerwear', 'front', 'M', 'Black', 5, 'Concurrent review A valid min length text.');"
$sqlRevB = "INSERT INTO public.product_reviews (id, customer_id, customer_display_name, customer_email, order_id, order_number, order_item_id, purchase_date_ist, product_id, product_slug, product_title, product_sku, product_category, product_image_public_id, purchased_size, purchased_color, rating, comment) VALUES (gen_random_uuid(), '$custId', 'Buyer', 'p6conc-$runTag@videya.test', '$ordId', 'VDY-P6C-$runTag', '$oiId', now(), '$prodId', 'p6conc-slug-$runTag', 'Concurrency Overcoat', 'P6C-VAR-$runTag', 'outerwear', 'front', 'M', 'Black', 4, 'Concurrent review B valid min length text.');"

$r5 = Invoke-ParallelSqlPair -SqlA $sqlRevA -SqlB $sqlRevB
$ok5 = @($r5 | Where-Object { $_.Code -eq 0 }).Count
$fail5 = @($r5 | Where-Object { $_.Code -ne 0 -and $_.Output -match '23505|uq_product_reviews_active_order_item' }).Count
$revCnt = [int](Invoke-PsqlScalar "SELECT COUNT(*) FROM public.product_reviews WHERE order_item_id = '$oiId' AND withdrawn_at IS NULL;")
if ($ok5 -ne 1 -or $fail5 -ne 1 -or $revCnt -ne 1) {
  throw "Stage 5 Concurrency Test 5 FAILED: ok=$ok5 fail=$fail5 revCnt=$revCnt outputs=$($r5.Output -join ' | ')"
}
Write-Output "PASS P6-CONC [5/5]: Concurrent active review insertion allowed strictly 1 row (rival blocked with 23505)."
