# Local configuration inventory

17 December 2026 • testing source b7239d1. Set means nonempty in a local file, without proving validity or runtime precedence. Missing includes blank values. Never copy another machine's credentials. Files below are relative to the repository. Root .env.example is a template only.

Use "Yes" for the reproducible local profile, "Default" for optional settings with local defaults or runtime fallbacks, "Gate" for optional workflow dependencies and "No" for unused or intentionally disabled settings. Gate values can remain absent for offline tests. All VITE values are browser-visible.

## Backend

File • backend/.env. Dev maintains server configuration. Sadar owns database configuration. Provider administrators issue scoped integration values after approval. Each group below gives the owner and source.

| Variable | Purpose | Local | Dev needs | Owner and source |
|---|---|---|---|---|
| NODE_ENV | node env | Missing | Default | Dev / backend/src/config/env.ts |
| HOST | host | Set | Yes | Dev / loopback profile in README |
| PORT | port | Set | Yes | Dev / loopback profile in README |
| LOG_LEVEL | log level | Missing | Default | Dev / backend/src/config/env.ts |
| API_PREFIX | api prefix | Missing | Default | Dev / backend/src/config/env.ts |
| CORS_ORIGINS | cors origins | Set | Yes | Dev / loopback profile in README |
| BODY_LIMIT_BYTES | body limit bytes | Missing | Default | Dev / backend/src/config/env.ts |
| RATE_LIMIT_MAX | rate limit max | Missing | Default | Dev / backend/src/config/env.ts |
| RATE_LIMIT_WINDOW_MS | rate limit window ms | Missing | Default | Dev / backend/src/config/env.ts |
| TRUST_PROXY | trust proxy | Missing | Default | Dev / backend/src/config/env.ts |
| ENABLE_OPENAPI | enable openapi | Missing | Default | Dev / backend/src/config/env.ts |
| SUPABASE_URL | supabase url | Set | Yes | Sadar / Dev local CLI status for this stack only |
| SUPABASE_ANON_KEY | supabase anon key | Set | Yes | Sadar / Dev local CLI status for this stack only |
| SUPABASE_SERVICE_ROLE_KEY | supabase service role key | Set | Yes | Sadar / Dev local CLI status for this stack only |
| AUTH_COOKIE_SECRET | Sign session cookies | Set | Yes | Dev / independent 32 random bytes each, hex |
| OTP_HASH_SECRET | Protect OTP hashes | Set | Yes | Dev / independent 32 random bytes each, hex |
| CUSTOMER_SESSION_TTL_SECONDS | customer session ttl seconds | Missing | Default | Dev / backend/src/config/env.ts |
| ADMIN_SESSION_TTL_SECONDS | admin session ttl seconds | Missing | Default | Dev / backend/src/config/env.ts |
| OTP_TTL_SECONDS | otp ttl seconds | Missing | Default | Dev / backend/src/config/env.ts |
| AUTH_MAX_FAILED_ATTEMPTS | auth max failed attempts | Missing | Default | Dev / backend/src/config/env.ts |
| AUTH_LOCKOUT_SECONDS | auth lockout seconds | Missing | Default | Dev / backend/src/config/env.ts |
| AUTH_COOKIE_SECURE | auth cookie secure | Missing | Default | Dev / backend/src/config/env.ts |
| AUTH_COOKIE_SAME_SITE | auth cookie same site | Missing | Default | Dev / backend/src/config/env.ts |
| AUTH_COOKIE_DOMAIN | auth cookie domain | Missing | Default | Dev / backend/src/config/env.ts |
| CASHFREE_APP_ID | cashfree app id | Missing | Gate | Provider admin / sandbox console and approved return endpoint, on hold |
| CASHFREE_SECRET_KEY | cashfree secret key | Missing | Gate | Provider admin / sandbox console and approved return endpoint, on hold |
| CASHFREE_ENV | cashfree env | Missing | Default | Dev / backend schema defaults, keep providers off |
| CASHFREE_API_VERSION | cashfree api version | Missing | Default | Dev / backend schema defaults, keep providers off |
| CASHFREE_WEBHOOK_SECRET | cashfree webhook secret | Missing | Gate | Provider admin / sandbox console and approved return endpoint, on hold |
| CASHFREE_RETURN_URL | cashfree return url | Missing | Gate | Provider admin / sandbox console and approved return endpoint, on hold |
| CASHFREE_TIMEOUT_MS | cashfree timeout ms | Missing | Default | Dev / backend schema defaults, keep providers off |
| CASHFREE_WEBHOOK_TOLERANCE_SECONDS | cashfree webhook tolerance seconds | Missing | Default | Dev / backend schema defaults, keep providers off |
| SELLER_STATE | seller state | Set | Yes | Dev + Sadar / synthetic seller fixture for tax quotes |
| SELLER_GSTIN | seller gstin | Set | Yes | Dev + Sadar / synthetic seller fixture for tax quotes |
| GST_TAX_INCLUSIVE | gst tax inclusive | Set | Yes | Dev + Sadar / synthetic seller fixture for tax quotes |
| SHIPROCKET_EMAIL | shiprocket email | Missing | Gate | Provider admin / dedicated API user, pickup and webhook configuration |
| SHIPROCKET_PASSWORD | shiprocket password | Missing | Gate | Provider admin / dedicated API user, pickup and webhook configuration |
| SHIPROCKET_WEBHOOK_TOKEN | shiprocket webhook token | Missing | Gate | Provider admin / dedicated API user, pickup and webhook configuration |
| SHIPROCKET_WEBHOOK_SECRET | shiprocket webhook secret | Missing | Gate | Provider admin / dedicated API user, pickup and webhook configuration |
| SHIPROCKET_BASE_URL | shiprocket base url | Missing | Default | Dev / backend schema defaults, keep providers off |
| SHIPROCKET_PICKUP_POSTCODE | shiprocket pickup postcode | Missing | Gate | Provider admin / dedicated API user, pickup and webhook configuration |
| SHIPROCKET_PICKUP_LOCATION | shiprocket pickup location | Missing | Gate | Provider admin / dedicated API user, pickup and webhook configuration |
| SHIPROCKET_CHANNEL_ID | shiprocket channel id | Missing | Gate | Provider admin / dedicated API user, pickup and webhook configuration |
| SHIPROCKET_TIMEOUT_MS | shiprocket timeout ms | Missing | Default | Dev / backend schema defaults, keep providers off |
| SHIPROCKET_TOKEN_TTL_MS | shiprocket token ttl ms | Missing | Default | Dev / backend schema defaults, keep providers off |
| CLOUDINARY_CLOUD_NAME | cloudinary cloud name | Missing | Gate | Provider admin / isolated media environment console |
| CLOUDINARY_API_KEY | cloudinary api key | Missing | Gate | Provider admin / isolated media environment console |
| CLOUDINARY_API_SECRET | cloudinary api secret | Missing | Gate | Provider admin / isolated media environment console |
| CLOUDINARY_UPLOAD_BASE_URL | cloudinary upload base url | Missing | Default | Dev / backend schema defaults, keep providers off |
| CLOUDINARY_ADMIN_BASE_URL | cloudinary admin base url | Missing | Default | Dev / backend schema defaults, keep providers off |
| CLOUDINARY_TIMEOUT_MS | cloudinary timeout ms | Missing | Default | Dev / backend schema defaults, keep providers off |
| RESEND_API_KEY | resend api key | Missing | Gate | Provider admin / restricted key and verified domain |
| RESEND_FROM_EMAIL | resend from email | Missing | Gate | Provider admin / restricted key and verified domain |
| RESEND_BASE_URL | resend base url | Missing | Default | Dev / backend schema defaults, keep providers off |
| MSG91_AUTH_KEY | msg91 auth key | Missing | Gate | Provider admin / approved sender and template console |
| MSG91_SENDER_ID | msg91 sender id | Missing | Gate | Provider admin / approved sender and template console |
| MSG91_BASE_URL | msg91 base url | Missing | Default | Dev / backend schema defaults, keep providers off |
| MSG91_RECOVERY_OTP_TEMPLATE_ID | msg91 recovery otp template id | Missing | Gate | Provider admin / approved sender and template console |
| MSG91_CONTACT_VERIFY_TEMPLATE_ID | msg91 contact verify template id | Missing | Gate | Provider admin / approved sender and template console |
| MSG91_DELIVERY_OTP_TEMPLATE_ID | msg91 delivery otp template id | Missing | Gate | Provider admin / approved sender and template console |
| MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID | msg91 delivery confirmed template id | Missing | Gate | Provider admin / approved sender and template console |
| MSG91_ORDER_CONFIRMED_TEMPLATE_ID | msg91 order confirmed template id | Missing | Gate | Provider admin / approved sender and template console |
| OPS_ALERT_EMAIL | ops alert email | Missing | Gate | Dev / approved test inbox or local service URL |
| SUPPORT_EMAIL | support email | Missing | Gate | Dev / approved test inbox or local service URL |
| CUSTOMER_APP_URL | customer app url | Missing | Gate | Dev / approved test inbox or local service URL |
| ADMIN_APP_URL | admin app url | Missing | Gate | Dev / approved test inbox or local service URL |
| NOTIFICATION_TIMEOUT_MS | notification timeout ms | Missing | Default | Dev / backend schema defaults, keep providers off |
| PYTHON_SERVICE_URL | python service url | Missing | Gate | Dev / approved test inbox or local service URL |

## customer

File • apps/customer/.env.development.local

| Variable | Purpose | Local | Dev needs | Owner and source |
|---|---|---|---|---|
| VITE_ADMIN_APP_URL | admin app url | Set | Yes | Frontend / README local profile |
| VITE_API_BASE_URL | api base url | Set | Yes | Frontend / README local profile |
| VITE_CASHFREE_ENV | cashfree env | Set | Gate | Frontend / sandbox only, payments on hold |
| VITE_CLOUDINARY_CLOUD_NAME | cloudinary cloud name | Missing | Gate | Frontend / approved public media identifier |
| VITE_CUSTOMER_APP_URL | customer app url | Set | Yes | Frontend / README local profile |
| VITE_ENABLE_PREVIEW_DEMO | enable preview demo | Set | Yes | Frontend / README local profile |
| VITE_SUPABASE_ANON_KEY | supabase anon key | Missing | No | Sadar / leave blank for API-only tests |
| VITE_SUPABASE_URL | supabase url | Missing | No | Sadar / leave blank for API-only tests |
| VITE_ENABLE_V1_1_FEATURES | enable v1 1 features | Set | Yes | Frontend / README local profile |

## admin

File • apps/admin/.env.development.local

| Variable | Purpose | Local | Dev needs | Owner and source |
|---|---|---|---|---|
| VITE_ADMIN_APP_URL | admin app url | Set | Yes | Frontend / README local profile |
| VITE_ADMIN_USE_FIXTURES | admin use fixtures | Set | Yes | Frontend / README local profile |
| VITE_API_BASE_URL | api base url | Set | Yes | Frontend / README local profile |
| VITE_CLOUDINARY_CLOUD_NAME | cloudinary cloud name | Missing | Gate | Frontend / approved public media identifier |
| VITE_CUSTOMER_APP_URL | customer app url | Set | Yes | Frontend / README local profile |
| VITE_ENABLE_PREVIEW_DEMO | enable preview demo | Set | Yes | Frontend / README local profile |
| VITE_ENABLE_V1_1_FEATURES | enable v1 1 features | Set | Yes | Frontend / README local profile |

## Other contexts

- Supabase local config in tmp/videya/videya-local/supabase/config.jsonc references optional template inputs. Sadar owns these. Leave unset for Dev. OPENAI_API_KEY enables external AI, SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN enables Twilio authentication, SUPABASE_AUTH_EXTERNAL_APPLE_SECRET is for Apple login. S3_HOST and S3_REGION address object storage, S3_ACCESS_KEY and S3_SECRET_KEY authenticate it. No values supplied in testing application files. Obtain only from the corresponding authorized service console.
- No implemented Google Maps or Google OAuth variable found in the audited app configuration. Neither is required. Do not provision either.
- DEV and PROD are Vite mode flags. VERCEL_ENV is platform metadata. VERCEL_OIDC_TOKEN appears in primary-worktree apps/admin/.env.local and apps/customer/.env.local only. These platform-managed values are unnecessary for Dev. Never transfer them. LOCALAPPDATA, USERNAME and USERDOMAIN are Windows-provided script context.
- Primary also has apps/customer/.env entries for the API base, public Cloudinary name and Supabase URL and anon key. Do not reuse them. Its backend and both development overrides share the testing key inventory. The cart worktree has only the Customer development override alongside templates. Configuration status above applies to testing only.
