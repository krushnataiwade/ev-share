/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin for production builds; empty in development (Vite proxies /api). */
  readonly VITE_API_URL?: string;
  /** Map tile URL template; defaults to OpenStreetMap's standard tiles. */
  readonly VITE_MAP_TILE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
