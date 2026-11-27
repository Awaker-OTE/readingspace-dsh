#!/usr/bin/env node
/**
 * Safe local installer for DeepSeek Harness profiles (`desktop` and `web`).
 *
 * - Creates timestamped `.bak` backups of profile `package.json` before first modification.
 * - Copies built `dsh-readingspace` package files into `<profile>/node_modules/dsh-readingspace`
 *   (compatible with Electron packaged runtime & pnpm workspaces without mutating remote locks).
 * - Appends `"dsh-readingspace"` to `package.json#dsh.profile.bundles` idempotently.
 */
import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DSH_HOME = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
const PKG_NAME = 'dsh-readingspace'

const args = process.argv.slice(2)
const uninstall = args.includes('--uninstall')
const targetProfiles = args.filter((a) => !a.startsWith('-'))
const profiles = targetProfiles.length > 0 ? targetProfiles : ['desktop', 'web']

function timestampTag() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

async function syncProfile(profileName) {
  const profileDir = resolve(DSH_HOME, 'profiles', profileName)
  const pkgJsonPath = join(profileDir, 'package.json')
  if (!existsSync(pkgJsonPath)) {
    console.log(`[skip] Profile "${profileName}" not found at ${profileDir}`)
    return
  }

  const rawPkg = await readFile(pkgJsonPath, 'utf8')
  const pkg = JSON.parse(rawPkg)
  pkg.dsh ??= {}
  pkg.dsh.profile ??= {}
  pkg.dsh.profile.bundles ??= []

  const destPkgDir = join(profileDir, 'node_modules', PKG_NAME)
  const fallbackPkgDir = join(profileDir, '.dsh-module-fallback', 'node_modules', PKG_NAME)

  if (uninstall) {
    pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((b) => b !== PKG_NAME)
    if (pkg.dependencies) delete pkg.dependencies[PKG_NAME]
    await writeFile(pkgJsonPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
    await rm(destPkgDir, { recursive: true, force: true })
    await rm(fallbackPkgDir, { recursive: true, force: true })
    console.log(`[uninstall] Removed ${PKG_NAME} from profile "${profileName}"`)
    return
  }

  // Backup profile package.json once per run before touching it
  const bakPath = `${pkgJsonPath}.${timestampTag()}.readingspace.bak`
  await copyFile(pkgJsonPath, bakPath)

  // Copy built artifact bundle cleanly into profile's node_modules/dsh-readingspace
  for (const targetDir of [destPkgDir, existsSync(join(profileDir, '.dsh-module-fallback')) ? fallbackPkgDir : null]) {
    if (!targetDir) continue
    await rm(targetDir, { recursive: true, force: true })
    await mkdir(targetDir, { recursive: true })
    for (const item of ['package.json', 'cordis.patch.yml', 'icon.svg', 'README.md', 'lib', 'assets']) {
      const srcItem = join(ROOT, item)
      if (existsSync(srcItem)) {
        await cp(srcItem, join(targetDir, item), { recursive: true })
      }
    }
  }

  if (!pkg.dsh.profile.bundles.includes(PKG_NAME)) {
    pkg.dsh.profile.bundles.push(PKG_NAME)
    await writeFile(pkgJsonPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
    console.log(`[install] Registered "${PKG_NAME}" in ${profileName}/package.json (backup: ${bakPath})`)
  } else {
    console.log(`[update] Updated "${PKG_NAME}" artifacts in ${profileName}/node_modules/${PKG_NAME}`)
  }
}

async function main() {
  if (!uninstall && (!existsSync(join(ROOT, 'lib/index.js')) || !existsSync(join(ROOT, 'lib/client.js')))) {
    throw new Error('Build artifacts missing under lib/. Run `npm run build` first.')
  }
  for (const p of profiles) {
    await syncProfile(p)
  }
}

main().catch((err) => {
  console.error('[install-local] Error:', err)
  process.exit(1)
})
