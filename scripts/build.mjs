import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const LIB_DIR = resolve(ROOT, 'lib')
const ASSETS_DIR = resolve(ROOT, 'assets')

/**
 * Platform modules shared by the DeepSeek Harness browser shell (`window.__ModuleLoader__`).
 * Externalizing ONLY these guaranteed seed-table modules ensures 0 missing runtime imports.
 */
const DSH_CLIENT_PLATFORM_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
]

async function copyPdfJsAssets() {
  await mkdir(ASSETS_DIR, { recursive: true })
  const pdfMain = resolve(ROOT, 'node_modules/pdfjs-dist/build/pdf.min.mjs')
  const pdfWorker = resolve(ROOT, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs')
  if (existsSync(pdfMain)) {
    await copyFile(pdfMain, resolve(ASSETS_DIR, 'pdf.min.mjs'))
  }
  if (existsSync(pdfWorker)) {
    await copyFile(pdfWorker, resolve(ASSETS_DIR, 'pdf.worker.min.mjs'))
  }
}

async function main() {
  await rm(LIB_DIR, { recursive: true, force: true })
  await mkdir(resolve(LIB_DIR, 'types', 'client'), { recursive: true })
  await copyPdfJsAssets()

  // 1. Build Node Host half -> `lib/index.js` (ESM with `createRequire` shim for CJS deps like `ws`)
  await build({
    entryPoints: [resolve(ROOT, 'src/index.ts')],
    outfile: resolve(LIB_DIR, 'index.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    sourcemap: false,
    banner: {
      js: 'import { createRequire as __rsCreateRequire } from "node:module"; const require = __rsCreateRequire(import.meta.url);',
    },
    external: ['@deepseek-ai/*', 'bufferutil', 'utf-8-validate', 'canvas', '@napi-rs/canvas'],
  })

  // Smoke-verify pure ESM import of `lib/index.js` in an isolated `--input-type=module` process
  // (catches any missing dynamic `require("events")` / CJS interop error before packaging!)
  const builtEntryHref = pathToFileURL(resolve(LIB_DIR, 'index.js')).href
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
        import { registerHooks } from 'node:module';
        registerHooks({
          resolve(specifier, context, nextResolve) {
            if (specifier.startsWith('@deepseek-ai/')) {
              return {
                url: 'data:text/javascript,export const BUNDLED_SKILL_RANK = 50; export const defineTool = (x) => x; export const createUserMessage = (x) => x; export default {};',
                shortCircuit: true,
              };
            }
            return nextResolve(specifier, context);
          }
        });
        const mod = await import(${JSON.stringify(builtEntryHref)});
        if (typeof mod.apply !== 'function') throw new Error('Missing apply export');
      `,
    ],
    { stdio: 'inherit' },
  )

  // 2. Build Browser Client half -> CJS wrapped in `window.__ModuleLoader__.load({ id, factory })`
  const clientResult = await build({
    entryPoints: [resolve(ROOT, 'src/client/index.tsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    external: DSH_CLIENT_PLATFORM_EXTERNALS,
  })

  const rawCjs = clientResult.outputFiles[0].text
  const wrappedClientJs = [
    'window.__ModuleLoader__.load({',
    '  id: "dsh-readingspace",',
    '  factory: (require) => {',
    '    var module = { exports: {} };',
    '    var exports = module.exports;',
    '    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });',
    rawCjs,
    '    return module.exports;',
    '  }',
    '});',
    '',
  ].join('\n')

  await writeFile(resolve(LIB_DIR, 'client.js'), wrappedClientJs, 'utf8')

  // 3. Emit lightweight TypeScript entry declarations expected by `package.json#exports`
  await writeFile(
    resolve(LIB_DIR, 'types/index.d.ts'),
    `export declare const name = 'dsh-readingspace';\nexport declare function apply(ctx: unknown, config?: unknown): void;\n`,
    'utf8',
  )
  await writeFile(
    resolve(LIB_DIR, 'types/client/index.d.ts'),
    `export declare const inject: readonly string[];\nexport declare function apply(ctx: unknown): void;\n`,
    utf8Encoding(),
  )

  console.log('[dsh-readingspace] Built lib/index.js, lib/client.js, and copied pdf.js assets successfully.')
}

function utf8Encoding() {
  return 'utf8'
}

main().catch((err) => {
  console.error('[dsh-readingspace] Build failed:', err)
  process.exit(1)
})
