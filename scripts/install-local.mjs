#!/usr/bin/env node
/**
 * Official-compatible local tarball installer for DeepSeek Harness profiles (`desktop` & `web`).
 *
 * 1. Packs `dsh-readingspace` into `release/dsh-readingspace-<version>.tgz`.
 * 2. Runs pnpm in each target profile (`desktop`, `web`) to install the tarball into
 *    `package.json#dependencies` and `pnpm-lock.yaml` (so pnpm never prunes it and
 *    Node ESM resolves peer `@deepseek-ai/*` packages cleanly inside the profile).
 * 3. Ensures `"dsh-readingspace"` is listed in `package.json#dsh.profile.bundles`.
 */
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(dirname(fileURLToPath(import.meta.url))))
const DSH_HOME = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
const PKG_NAME = 'dsh-readingspace'

const DSH_APP_BIN = '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
const DSH_APP_PNPM = '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs'

const args = process.argv.slice(2)
const uninstall = args.includes('--uninstall')
const targetProfiles = args.filter((a) => !a.startsWith('-'))
const profiles = targetProfiles.length > 0 ? targetProfiles : ['desktop', 'web']

function runProfilePnpm(profileDir, pnpmArgs) {
  if (existsSync(DSH_APP_BIN) && existsSync(DSH_APP_PNPM)) {
    execFileSync(DSH_APP_BIN, [DSH_APP_PNPM, '--dir', profileDir, ...pnpmArgs], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: 'inherit',
    })
    return
  }
  execFileSync('pnpm', ['--dir', profileDir, ...pnpmArgs], {
    env: process.env,
    stdio: 'inherit',
  })
}

async function packTarball() {
  const releaseDir = join(ROOT, 'release')
  await mkdir(releaseDir, { recursive: true })
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
  const tgzName = `${pkg.name}-${pkg.version}.tgz`
  const tgzPath = join(releaseDir, tgzName)
  await rm(tgzPath, { force: true })
  execFileSync('npm', ['pack', '--pack-destination', releaseDir], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  return tgzPath
}

async function syncProfile(profileName, tarballPath) {
  const profileDir = resolve(DSH_HOME, 'profiles', profileName)
  const pkgJsonPath = join(profileDir, 'package.json')
  if (!existsSync(pkgJsonPath)) {
    console.log(`[skip] Profile "${profileName}" not found at ${profileDir}`)
    return
  }

  // Clean up any stale manual `.bak` files we created inside the profile dir earlier so the dir stays tidy
  const existingSymlink = join(profileDir, 'node_modules', PKG_NAME)

  if (uninstall) {
    try {
      runProfilePnpm(profileDir, ['remove', PKG_NAME])
    } catch {
      await rm(existingSymlink, { recursive: true, force: true })
    }
    const pkg = JSON.parse(await readFile(pkgJsonPath, 'utf8'))
    if (pkg.dsh?.profile?.bundles) {
      pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((b) => b !== PKG_NAME)
    }
    if (pkg.dependencies) delete pkg.dependencies[PKG_NAME]
    await writeFile(pkgJsonPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
    console.log(`[uninstall] Removed ${PKG_NAME} from profile "${profileName}"`)
    return
  }

  // Backup profile package.json safely into our own release backup folder (not cluttering profile root)
  const backupDir = join(ROOT, 'release', 'profile-backups')
  await mkdir(backupDir, { recursive: true })
  await copyFile(pkgJsonPath, join(backupDir, `${profileName}-package.json.bak`))

  // Remove any manual symlink before letting pnpm install the tarball cleanly
  await rm(existingSymlink, { recursive: true, force: true })
  await rm(join(profileDir, '.dsh-module-fallback', 'node_modules', PKG_NAME), { recursive: true, force: true })

  // Install local tarball via pnpm so lockfile & node_modules/.pnpm are 100% canonical
  const spec = `file:${tarballPath}`
  runProfilePnpm(profileDir, ['add', '--save-prod', spec])

  // Ensure `dsh.profile.bundles` includes `dsh-readingspace`
  const pkg = JSON.parse(await readFile(pkgJsonPath, 'utf8'))
  pkg.dsh ??= {}
  pkg.dsh.profile ??= {}
  pkg.dsh.profile.bundles ??= []
  if (!pkg.dsh.profile.bundles.includes(PKG_NAME)) {
    pkg.dsh.profile.bundles.push(PKG_NAME)
    await writeFile(pkgJsonPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  }

  console.log(`[install] Installed ${PKG_NAME} (${spec}) into profile "${profileName}"`)
}

async function main() {
  if (uninstall) {
    for (const p of profiles) await syncProfile(p, '')
    return
  }
  if (!existsSync(join(ROOT, 'lib/index.js')) || !existsSync(join(ROOT, 'lib/client.js'))) {
    throw new Error('Build artifacts missing under lib/. Run `pnpm run build` first.')
  }
  const tgzPath = await packTarball()
  for (const p of profiles) {
    await syncProfile(p, tgzPath)
  }
  console.log('[install] Installation complete. Restart or reload DeepSeek Harness to apply changes.')
}

main().catch((err) => {
  console.error('[install-local] Error:', err)
  process.exit(1)
})
