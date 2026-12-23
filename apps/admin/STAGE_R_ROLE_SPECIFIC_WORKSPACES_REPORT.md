# Stage R · Role-specific workspaces

The shared Admin dashboard keeps OWNER on the executive view. Other workspaces consume the existing permission-filtered store and dashboard summary. Navigation actions reuse the V1 visibility helper. Unrecognized roles do not fall through to the executive panel. The customer support role remains absent. No permission grants or backend edits.

| Role | Entry | Permission count | Light / dark |
|---|---|---:|---|
| OWNER | Executive overview and permitted financials | 36 | [Light](docs/stage-r/verified-owner-light.jpg) / [Dark](docs/stage-r/verified-owner-dark.jpg) |
| MANAGER | Daily queues, returns, fulfillment, stock and analytics link | 28 | [Light](docs/stage-r/verified-manager-light.jpg) / [Dark](docs/stage-r/verified-manager-dark.jpg) |
| ORDER_STAFF | Orders awaiting action, dispatch, shipments and returns | 12 | [Light](docs/stage-r/verified-order_staff-light.jpg) / [Dark](docs/stage-r/verified-order_staff-dark.jpg) |
| CONTENT_STAFF | Products, media, drops, collections and moderation | 12 | [Light](docs/stage-r/verified-content_staff-light.jpg) / [Dark](docs/stage-r/verified-content_staff-dark.jpg) |
| INVENTORY_STAFF | SKU availability, thresholds, adjustments and movement logs | 7 | [Light](docs/stage-r/verified-inventory_staff-light.jpg) / [Dark](docs/stage-r/verified-inventory_staff-dark.jpg) |

## Verification

All five permission lists matched the read-only testing worktree role definitions by name and count. Dashboard summary requires dashboard:view. Visual tests exercised all five entries under both themes with an unavailable summary. The staff link appeared only for OWNER. Direct /staff requests for all other roles rendered Restricted Section with staff:read required. This verifies the frontend route boundary only. A delayed MANAGER summary produced seven loading elements. The empty response showed zero for loaded empty records and Awaiting API for the absent return count. No fake successful requests or KPIs were added to the app.

Role landing cards hide order amounts outside the executive dashboard. Inventory management links use existing inventory write permission. Error notices avoid echoing backend exceptions. Unavailable feeds are distinguished from empty records. The order packing counter uses the same loaded-order filter as its warning state. Counts over loaded lists may be page-scoped. Dev must confirm global totals, the pending return field, pagination and the scope of finance:read for ORDER_STAFF and INVENTORY_STAFF. Their existing finance navigation remains governed by the original permission matrix. No new finance widgets. No local role simulator shipped.

Admin npm run typecheck, npm run build and npm test passed, 66/66 tests. Entry JS 606263 bytes, 154658 gzip. Live staff sessions, server denial, field redaction and operational writes remain pending. See Stage F for responsive scope and the master report for previews.
