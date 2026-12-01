import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The suite kit is used from source, so the Konto always ships the switcher of the same commit.
export default defineConfig({
  resolve: { alias: { '@parto/suite-kit': fileURLToPath(new URL('../packages/suite-kit/src/index.ts', import.meta.url)) } },
  build: { target: 'es2020' },
  test: { environment: 'jsdom' },
});
