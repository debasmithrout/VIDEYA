/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_CUSTOMER_APP_URL?: string;
  readonly VITE_ADMIN_APP_URL?: string;
  readonly VITE_CASHFREE_ENV?: 'sandbox' | 'production' | string;
  readonly VITE_CLOUDINARY_CLOUD_NAME?: string;
  readonly VITE_ENABLE_PREVIEW_DEMO?: string;
  readonly VITE_CUSTOMER_QA_FIXTURES?: string;
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __VIDEYA_PREVIEW_DEMO__: boolean;
