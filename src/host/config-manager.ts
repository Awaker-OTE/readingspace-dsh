import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  DEFAULT_READING_SPACE_BRIDGE_PORT,
  type IconStyle,
  type IntegrationsConfig,
  type ReadingSpacePluginConfig,
} from '../core/types.ts'
import { ReadingSpaceVaultStore } from '../core/vault-store.ts'

export function resolveDshHomeDir(): string {
  const envHome = process.env.DSH_HOME?.trim()
  return envHome ? resolve(envHome) : join(homedir(), '.dsh')
}

export function getDefaultStandaloneSpacePath(): string {
  return join(resolveDshHomeDir(), 'readingspace-space')
}

export function getPluginConfigV2Path(): string {
  return join(resolveDshHomeDir(), 'readingspace', 'config-v2.json')
}

export class ReadingSpaceConfigManager {
  private config: ReadingSpacePluginConfig
  private activeStore: ReadingSpaceVaultStore
  private readonly configFilePath: string
  private readonly defaultSpacePath: string

  constructor(overrides?: Partial<ReadingSpacePluginConfig>) {
    this.defaultSpacePath = getDefaultStandaloneSpacePath()
    this.configFilePath = getPluginConfigV2Path()

    const defaultIntegrations: IntegrationsConfig = {
      obsidianEnabled: false,
      obsidianMode: 'sync',
      obsidianVaultPath: '',
      webMnBridgeEnabled: false,
      bridgePort: DEFAULT_READING_SPACE_BRIDGE_PORT,
      bridgeToken: `rs-${randomBytes(10).toString('hex')}`,
      ...(overrides?.integrations ?? {}),
    }

    this.config = {
      standaloneLibraryPath: overrides?.standaloneLibraryPath?.trim()
        ? resolve(overrides.standaloneLibraryPath.trim())
        : this.defaultSpacePath,
      defaultPresentation: overrides?.defaultPresentation ?? 'workspace',
      iconStyle: overrides?.iconStyle === 'emoji' ? 'emoji' : 'lucide',
      ttsRate: overrides?.ttsRate ?? 1.0,
      integrations: defaultIntegrations,
    }
    this.activeStore = this.buildActiveStore()
  }

  private buildActiveStore(): ReadingSpaceVaultStore {
    const { integrations, standaloneLibraryPath } = this.config
    // Option A ('mount'): when Obsidian connector is explicitly enabled AND mode === 'mount'
    if (
      integrations.obsidianEnabled &&
      integrations.obsidianMode === 'mount' &&
      integrations.obsidianVaultPath.trim() !== ''
    ) {
      return new ReadingSpaceVaultStore(resolve(integrations.obsidianVaultPath.trim()), {
        allowStandaloneSeed: false,
      })
    }
    // Standalone mode (or Option B 'sync' where DSH keeps its own library!)
    const absStandalone = resolve(standaloneLibraryPath)
    const isDefaultSpace = absStandalone === resolve(this.defaultSpacePath)
    return new ReadingSpaceVaultStore(absStandalone, {
      allowStandaloneSeed: isDefaultSpace,
    })
  }

  isStandaloneMode(): boolean {
    const { integrations } = this.config
    return !(
      integrations.obsidianEnabled &&
      integrations.obsidianMode === 'mount' &&
      integrations.obsidianVaultPath.trim() !== ''
    )
  }

  getConfig(): ReadingSpacePluginConfig {
    return {
      ...this.config,
      integrations: { ...this.config.integrations },
    }
  }

  getStore(): ReadingSpaceVaultStore {
    return this.activeStore
  }

  async load(): Promise<ReadingSpacePluginConfig> {
    if (existsSync(this.configFilePath)) {
      try {
        const saved = JSON.parse(await readFile(this.configFilePath, 'utf8')) as Partial<ReadingSpacePluginConfig>
        this.applyPatchInMemory(saved)
      } catch {
        // Keep clean defaults on malformed JSON
      }
    } else {
      await this.persist()
    }
    this.activeStore = this.buildActiveStore()
    await this.activeStore.initialize()
    return this.getConfig()
  }

  async update(patch: {
    standaloneLibraryPath?: string
    defaultPresentation?: 'workspace' | 'companion'
    iconStyle?: IconStyle
    ttsRate?: number
    integrations?: Partial<IntegrationsConfig>
  }): Promise<ReadingSpacePluginConfig> {
    this.applyPatchInMemory(patch as Partial<ReadingSpacePluginConfig>)
    this.activeStore = this.buildActiveStore()
    await this.activeStore.initialize()
    await this.persist()
    return this.getConfig()
  }

  private applyPatchInMemory(patch: Partial<ReadingSpacePluginConfig>): void {
    if (typeof patch.standaloneLibraryPath === 'string' && patch.standaloneLibraryPath.trim() !== '') {
      this.config.standaloneLibraryPath = resolve(patch.standaloneLibraryPath.trim())
    }
    if (patch.defaultPresentation === 'workspace' || patch.defaultPresentation === 'companion') {
      this.config.defaultPresentation = patch.defaultPresentation
    }
    if (patch.iconStyle === 'lucide' || patch.iconStyle === 'emoji') {
      this.config.iconStyle = patch.iconStyle
    }
    if (typeof patch.ttsRate === 'number' && Number.isFinite(patch.ttsRate)) {
      this.config.ttsRate = Math.max(0.5, Math.min(2.5, patch.ttsRate))
    }
    if (patch.integrations && typeof patch.integrations === 'object') {
      const inc = patch.integrations
      const cur = this.config.integrations
      this.config.integrations = {
        obsidianEnabled: typeof inc.obsidianEnabled === 'boolean' ? inc.obsidianEnabled : cur.obsidianEnabled,
        obsidianMode: inc.obsidianMode === 'mount' || inc.obsidianMode === 'sync' ? inc.obsidianMode : cur.obsidianMode,
        obsidianVaultPath:
          typeof inc.obsidianVaultPath === 'string' ? inc.obsidianVaultPath.trim() : cur.obsidianVaultPath,
        webMnBridgeEnabled:
          typeof inc.webMnBridgeEnabled === 'boolean' ? inc.webMnBridgeEnabled : cur.webMnBridgeEnabled,
        bridgePort:
          typeof inc.bridgePort === 'number' && Number.isFinite(inc.bridgePort)
            ? Math.max(1024, Math.min(65535, Math.trunc(inc.bridgePort)))
            : cur.bridgePort,
        bridgeToken:
          typeof inc.bridgeToken === 'string' && inc.bridgeToken.trim() !== ''
            ? inc.bridgeToken.trim()
            : cur.bridgeToken,
      }
    }
  }

  private async persist(): Promise<void> {
    await mkdir(dirname(this.configFilePath), { recursive: true })
    const tmp = `${this.configFilePath}.tmp.${process.pid}.${Date.now()}`
    await writeFile(tmp, JSON.stringify(this.config, null, 2), 'utf8')
    await rename(tmp, this.configFilePath)
  }
}
