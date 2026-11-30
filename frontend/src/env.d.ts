/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" builds the /dev/ui kit page into a production build (the end-to-end tests do this). */
  readonly VITE_SHOW_UI_KIT?: string;
}
