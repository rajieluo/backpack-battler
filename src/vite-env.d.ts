/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://abcd1234.supabase.co (hosted build only). */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase publishable key (sb_publishable_...) or legacy anon key. Safe to ship in the page. */
  readonly VITE_SUPABASE_KEY?: string;
  /** '1' builds a Legendary test copy: every new run is a ?legendary test run (separate test artifact). */
  readonly VITE_LEGENDARY_TEST?: string;
}
