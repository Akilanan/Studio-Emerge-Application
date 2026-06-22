/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute base URL of the API in production builds (e.g. https://api.dhanvanth.dpdns.org/api/v1). */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
