import {defineConfig} from 'tsup';

export default defineConfig(options => ({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  // dist/ is never wiped, only overwritten: the backend and Vite read it while pnpm dev runs, also when pnpm build or
  // pnpm typecheck rebuilds it in a second terminal. A wipe left the backend watcher without the types until a restart.
  clean: false,
  sourcemap: true,
  target: 'es2022',
}));
