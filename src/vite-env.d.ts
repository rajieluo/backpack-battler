/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://abcd1234.supabase.co (hosted build only). */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase publishable key (sb_publishable_...) or legacy anon key. Safe to ship in the page. */
  readonly VITE_SUPABASE_KEY?: string;
}
