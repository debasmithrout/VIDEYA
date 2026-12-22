# Staging and service handoff for Debasmith and Sadar

**Proposal for review only.** The CMS, generation and support operations below are requested contracts. No route, schema, permission, provider or release approval is implied. Return reviewed OpenAPI schemas, migration references, error examples and sanitized fixtures for success, absence and denial. Do not send keys in chat.

## Staging first

Debasmith, supply the approved HTTPS API origin including /api/v1 and confirm session, logout, refresh/expiry, CSRF and request correlation conventions. Both Vite projects read VITE_API_BASE_URL at build time and otherwise target localhost:5000/api/v1. Bind only to Preview after approval. Set Admin VITE_CUSTOMER_APP_URL to the current Customer Preview origin. Keep VITE_ENABLE_PREVIEW_DEMO, VITE_ADMIN_USE_FIXTURES, VITE_CUSTOMER_QA_FIXTURES and VITE_ENABLE_V1_1_FEATURES false. Rebuild both Previews on API URL changes.

- Allow the two explicit preview origins with credentials, Vary Origin and OPTIONS handling. Confirm GET, POST, PATCH and DELETE, Content-Type, If-Match, Idempotency-Key and the chosen CSRF header. Expose ETag, Retry-After and request ID. No credentialed wildcard. Confirm distinct HttpOnly Secure customer and staff cookies, scoped paths, session rotation and SameSite policy for actual domains. Validate Origin and CSRF for writes. If cross-site cookie restrictions prevent sessions, agree same-site staging domains before tests.
- Probe GET /auth/session and /admin/auth/session with credentials included. Confirm authenticated customer shape {user:{id,fullName,email,emailVerified,mobileVerified,role,vipTier}} and staff {adminId,name,email,role}. Agree unauthenticated null vs 401. Verify crossed cookies fail. Test GET /customer/orders on two isolated customer accounts. Use five scoped staff accounts for positive and direct denial cases. Never infer server access from the sidebar.
- Sadar, confirm staging project isolation, migration version, grants, RLS, RPC execution rights, storage bucket policies, redacted logs and synthetic reset plan. Confirm separate restricted browser Maps key, OAuth callback origins, sandbox-only mail, media, SMS and shipping status. No service credential in Vite. Provide decisions on unavailable features, not substitute data.

## Shared wire rules for proposed endpoints

All paths below are relative to the API base. JSON envelope {success:true,data:T,error:null} or {success:false,data:null,error:{code,message,fields?,requestId}}. Opaque string IDs. RFC3339 UTC instants, IST editor presentation, exclusive end time. Lists use ?cursor=&limit= and {items,nextCursor:null|string}. Server derives identity. 401 session, 403 denied capability, 404 absent or invisible object, 409 invalid transition, 412 stale If-Match, 422 field errors, 429 throttled with Retry-After, 503 unavailable. Require idempotency keys on creation and actions, bind to actor and payload, replay same result and reject reuse with different input. Return ETag for revisioned reads. No raw provider error bodies.

## CMS and publishing

|Operation|Required data inside envelope|
|---|---|
|GET /homepage|Published snapshot only, version, publishedAt, ETag. No draft URLs. Agree cache invalidation and first-publication absence.|
|GET /admin/homepage/draft|Snapshot with revision, baseVersion, state, updatedAt and permitted actions.|
|PATCH /admin/homepage/draft|If-Match revision and partial snapshot. Replace ordered arrays atomically, return normalized draft and new ETag.|
|POST /admin/homepage/media/sign|{kind,mime,bytes,width,height,sha256} → {uploadUrl,fields,assetId,expiresAt}. Confirm verified asset via POST /admin/homepage/media/complete with {assetId}.|
|POST /admin/homepage/preview|{revision,viewport} → {url,expiresAt}. Scope access to editor and revision. No index or shared cache.|
|POST /admin/homepage/validate|{revision} → {valid,issues:[{path,code,message}]}. Repeat within publication.|
|POST /admin/homepage/publish|{revision,approvedByReviewId,startAt?,endAt?} → {state,version,effectiveAt}. Scheduled is distinct from published.|
|GET /admin/homepage/history|List {version,revision,action,actorId,at,reason}.|
|POST /admin/homepage/archive or /rollback|{targetVersion,reason} plus If-Match → new revision and state. No destructive history edits.|

Snapshot requires ordered campaigns [{id,heading,description,cta:{label,path},desktopAssetId,mobileAssetId,videoAssetId?,posterAssetId?,alt,active,startAt,endAt}], lookbook outfit IDs and approved pins, deals {productIds,collectionIds,offerIds}, release IDs and plain editorial text. Fix order to hero, runway, deals and releases. Validate internal destinations, media type, signed ownership, dimensions, duration, alt, referenced SKU validity, schedules and collisions. Agree upload limits before wiring. No arbitrary HTML, pricing, stock or tax writes. Confirm homepage:read/write and separately authorized publisher matrix. Sadar to enforce draft isolation, immutable audit, uniqueness of current version, atomic revision swap and outbox invalidation. A rejected or failed publish must leave the previous snapshot available.

## Gemini content only

POST /admin/content/generations with {format,prompt,context,revision?,viewport?}. Agree stable enum for headline, description, product copy, CTA, seasonal, collection, editorial, banner concept, desktop and mobile. Success {generationId,copy,model,createdAt,usage:{inputTokens,outputTokens},reviewState:"draft"}. GET /admin/content/generations for scoped history. PATCH /admin/content/generations/:id with {copy} and If-Match for human edits. POST /admin/content/generations/:id/review with {decision,reason,revision} returns {reviewId,state,reviewedAt}. Changes invalidate prior approval. No publish side effect.

Dev to mediate server-side keys, redact sensitive prompts, authorize generation and review separately, enforce budgets before dispatch and prevent duplicate billing. Return distinct RATE_LIMITED, QUOTA_EXHAUSTED, COST_LIMIT, SAFETY_BLOCKED and PROVIDER_UNAVAILABLE. Confirm timeout, retries and retention. Sadar to isolate usage ledger, revisions and reviewer audit. No image generation, Sales AI, support inference, inventory or payment operations under this contract.

## Customer care and staff desk

|Operation|Required contract|
|---|---|
|GET /customer/orders and /customer/orders/:id|Existing session-owned list/detail. Confirm line IDs, thumbnails, orderNumber, orderStatus, paymentStatus, current timeline event and courier. Require independently sourced shipment ETA or null. Dispatch text is insufficient.|
|POST /customer/support/threads|{category,orderId?,message} → {threadId,state,orderSummary?,version}. Recheck ownership on every request. Start or explicitly resume a context, never carry messages across order IDs.|
|GET /customer/support/threads and /:id/messages|Scoped history and ordered {id,threadId,senderKind,text,createdAt,sources?}. POST /:id/messages {text,clientMessageId} returns persisted message and reply state.|
|POST /customer/support/threads/:id/escalations|{reason} → {ticketId,state,position?,estimatedWaitSeconds?}. Omit unverified estimates.|
|POST /customer/support/threads/:id/callbacks|{verifiedContactId,consentVersion,consentAt,slotId?} → {id,maskedContact,state,scheduledAt?}. GET /customer/support/callbacks/:id for status, PATCH for permitted reschedule or cancellation.|
|POST /customer/support/threads/:id/feedback|Resolved cases only, {rating,comment?} → {id,recordedAt}.|
|GET /admin/support/tickets?scope=open, assigned or callbacks|Scoped case list {id,reference,topic,state,assignedToMe,callbackRequested,updatedAt}. GET /admin/support/tickets/:id returns permitted order summary, complaint, review and return references, history and messages only.|
|POST /admin/support/tickets/:id/{assign,notes,replies,resolve}|Respect version, queue membership and separate capabilities. Bodies respectively {assigneeId}, {text}, {text,reviewedDraftId?}, {resolution}. Return updated case and audit event ID. Private notes never enter customer responses.|
|GET /admin/support/knowledge and /admin/support/metrics|Approved policy versions and scoped aggregates with period, denominator and nullable CSAT.|
|POST /admin/support/tickets/:id/assist|{kind:summary or reply} → {draftId,text,sources}. Explicit human review before sending. No automatic mutations or calls.|

Debasmith must confirm role migration and assignment, escalation, resolution, note and contact policies. No active CUSTOMER_SUPPORT role or telephony action until authorized. Sadar to verify customer ownership, assignment-level RLS and revocation, separate internal notes, immutable consent and transition audit, idempotent callbacks and no unrestricted staff, finance or identity projection. Test foreign IDs, reassignment during read, stale resolution, repeated submissions, unavailable AI, missing ETA and unauthorized contact. Payment and invoice animations remain on hold.
