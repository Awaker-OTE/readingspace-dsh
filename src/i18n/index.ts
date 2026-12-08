/**
 * ReadingSpace DSH i18n public surface.
 *
 * Host (Node) consumers import from `./engine.ts` / `./errors.ts` (pure, no React);
 * Client (browser) consumers additionally import from `./store.ts` for the reactive hook.
 * Types are re-exported through `engine.ts` (single source, no duplicate star exports).
 */
export * from './engine.ts'
export * from './errors.ts'
export * from './store.ts'

