
/// <reference types="vite/client" />

interface ImportMeta {
  glob: typeof import('vite/client').glob
}
declare module '*.css'