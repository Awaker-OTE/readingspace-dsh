import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DEFAULT_READING_SPACE_BRIDGE_PORT, type ReadingSpacePluginConfig } from '../core/types.ts'
import { ReadingSpaceVaultStore } from '../core/vault-store.ts'

export function resolveDshHomeDir(): string {
  const envHome = process.env.DSH_HOME?.trim()
  return envHome ? resolve(envHome) : join(homedir(), '.dsh')
}

export function getDefaultStandaloneVaultPath(): string {
  return join(resolveDshHomeDir(), 'readingspace-vault')
}

export function getPluginConfigFilePath(): string {
  return join(resolveDshHomeDir(), 'readingspace', 'config.json')
}

export class ReadingSpaceConfigManager {
  private config: ReadingSpacePluginConfig
  private store: ReadingSpaceVaultStore
  private readonly configFilePath: string
  private readonly defaultVaultPath: string
  private readonly listeners = new Set<(cfg: ReadingSpacePluginConfig) => void>()

  constructor(overrides?: Partial<ReadingSpacePluginConfig>) {
    this.defaultVaultPath = getDefaultStandaloneVaultPath()
    this.configFilePath = getPluginConfigFilePath()
    this.config = {
      vaultPath: overrides?.vaultPath?.trim()
        ? resolve(overrides.vaultPath.trim())
        : this.defaultVaultPath,
      bridgeEnabled: overrides?.bridgeEnabled ?? true,
      bridgePort: overrides?.bridgePort ?? DEFAULT_READING_SPACE_BRIDGE_PORT,
      bridgeToken: overrides?.bridgeToken?.trim() || `rs-dsh-${randomBytes(12).toString('hex')}`,
      autoTakeoverPort: overrides?.autoTakeoverPort ?? true,
    }
    this.store = this.createStoreForPath(this.config.vaultPath)
  }

  private createStoreForPath(vaultPath: string): ReadingSpaceVaultStore {
    const abs = resolve(vaultPath)
    const isDefaultSandbox = abs === resolve(this.defaultVaultPath)
    return new ReadingSpaceVaultStore(abs, { allowSeedWhenEmpty: isDefaultSandbox })
  }

  getDefaultVaultPath(): string {
    return this.defaultVaultPath
  }

  getConfig(): ReadingSpacePluginConfig {
    return { ...this.config }
  }

  getStore(): ReadingSpaceVaultStore {
    return this.store
  }

  async load(): Promise<ReadingSpacePluginConfig> {
    if (existsSync(this.configFilePath)) {
      try {
        const saved = JSON.parse(await readFile(this.configFilePath, 'utf8')) as Partial<ReadingSpacePluginConfig>
        this.config = {
          vaultPath: typeof saved.vaultPath === 'string' && saved.vaultPath.trim() !== ''
            ? resolve(saved.vaultPath.trim())
            : this.config.vaultPath,
          bridgeEnabled: typeof saved.bridgeEnabled === 'boolean' ? saved.bridgeEnabled : this.config.bridgeEnabled,
          bridgePort: typeof saved.bridgePort === 'number' && Number.isFinite(saved.bridgePort)
            ? Math.max(1024, Math.min(65535, Math.trunc(saved.bridgePort)))
            : this.config.bridgePort,
          bridgeToken: typeof saved.bridgeToken === 'string' && saved.bridgeToken.trim() !== ''
            ? saved.bridgeToken.trim()
            : this.config.bridgeToken,
          autoTakeoverPort: typeof saved.autoTakeoverPort === 'boolean'
            ? saved.autoTakeoverPort
            : this.config.autoTakeoverPort,
        }
      } catch {
        // Keep defaults on malformed config file
      }
    } else {
      await this.persist()
    }
    this.store = this.createStoreForPath(this.config.vaultPath)
    await this.store.initialize()
    return this.getConfig()
  }

  async update(patch: Partial<ReadingSpacePluginConfig>): Promise<ReadingSpacePluginConfig> {
    const nextVault = typeof patch.vaultPath === 'string' && patch.vaultPath.trim() !== ''
      ? resolve(patch.vaultPath.trim())
      : this.config.vaultPath
    const vaultChanged = nextVault !== this.config.vaultPath

    this.config = {
      vaultPath: nextVault,
      bridgeEnabled: typeof patch.bridgeEnabled === 'boolean' ? patch.bridgeEnabled : this.config.bridgeEnabled,
      bridgePort: typeof patch.bridgePort === 'number' && Number.isFinite(patch.bridgePort)
        ? Math.max(1024, Math.min(65535, Math.trunc(patch.bridgePort)))
        : this.config.bridgePort,
      bridgeToken: typeof patch.bridgeToken === 'string' && patch.bridgeToken.trim() !== ''
        ? patch.bridgeToken.trim()
        : this.config.bridgeToken,
      autoTakeoverPort: typeof patch.autoTakeoverPort === 'boolean'
        ? patch.autoTakeoverPort
        : this.config.autoTakeoverPort,
    }

    if (vaultChanged) {
      this.store = this.createStoreForPath(this.config.vaultPath)
      await this.store.initialize()
    }
    await this.persist()
    for (const fn of this.listeners) {
      try { fn(this.getConfig()) } catch { /* ignore */ }
    }
    return this.getConfig()
  }

  onChange(listener: (cfg: ReadingSpacePluginConfig) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private async persist(): Promise<void> {
    await mkdir(dirname(this.configFilePath), { recursive: true })
    const tmp = `${this.configFilePath}.tmp.${process.pid}.${Date.now()}`
    await writeFile(tmp, JSON.stringify(this.config, null, 2), 'utf8')
    await rename(tmp, this.configFilePath)
  }
}
