/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __BUILD_TIME__: string;

interface ImportMetaEnv {
  readonly NEXT_PUBLIC_PWA_URL?: string;
  readonly NEXT_PUBLIC_DONATE_URL?: string;
  readonly VITE_API_URL?: string;
  readonly VITE_REALTIME_URL?: string;
  readonly VITE_BACKEND_URL?: string;
  readonly VITE_QUERY_CACHE_BUSTER?: string;
  readonly VITE_NOTIFICATIONS_WS_URL?: string;
  readonly VITE_VAPID_PUBLIC_KEY?: string;
  readonly NEXT_PUBLIC_RYBBIT_SCRIPT_URL?: string;
  readonly NEXT_PUBLIC_PWA_RYBBIT_SITE_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
