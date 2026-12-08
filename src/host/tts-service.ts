import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TtsCloudPresetId, TtsEngineConfig } from '../core/types.ts'
import { LOCALES, translate, type LocaleId } from '../i18n/engine.ts'

const AZURE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3'

export interface TtsVoicePreset {
  id: string
  name: string
  lang: 'zh' | 'en' | 'ja'
  gender: 'female' | 'male'
}

export interface TtsCloudProviderPresetMeta {
  id: TtsCloudPresetId
  label: string
  defaultEndpoint: string
  defaultModel: string
  defaultVoice: string
  recommendedVoices: Array<{ id: string; label: string }>
  hint: string
}

export function getTtsCloudPresets(locale: LocaleId = 'zh-CN'): readonly TtsCloudProviderPresetMeta[] {
  const c = LOCALES[locale].host.tts.cloudPresets
  return [
    {
      id: 'azure',
      label: c.azureLabel,
      defaultEndpoint: 'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1',
      defaultModel: 'azure-neural-24khz',
      defaultVoice: 'zh-CN-XiaoxiaoNeural',
      recommendedVoices: [
        { id: 'zh-CN-XiaoxiaoNeural', label: c.azureXiaoxiao },
        { id: 'zh-CN-YunxiNeural', label: c.azureYunxi },
        { id: 'zh-CN-XiaoyiNeural', label: c.azureXiaoyi },
        { id: 'zh-CN-YunjianNeural', label: c.azureYunjian },
        { id: 'en-US-JennyNeural', label: c.azureJenny },
        { id: 'en-GB-LibbyNeural', label: c.azureLibby },
        { id: 'ja-JP-NanamiNeural', label: c.azureNanami },
        { id: 'ja-JP-KeitaNeural', label: c.azureKeita },
      ],
      hint: c.azureHint,
    },
    {
      id: 'openai',
      label: c.openaiLabel,
      defaultEndpoint: 'https://api.openai.com/v1/audio/speech',
      defaultModel: 'gpt-4o-mini-tts',
      defaultVoice: 'nova',
      recommendedVoices: [
        { id: 'nova', label: c.openaiNova },
        { id: 'alloy', label: c.openaiAlloy },
        { id: 'shimmer', label: c.openaiShimmer },
        { id: 'echo', label: c.openaiEcho },
        { id: 'onyx', label: c.openaiOnyx },
      ],
      hint: c.openaiHint,
    },
    {
      id: 'dashscope',
      label: c.dashscopeLabel,
      defaultEndpoint: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
      defaultModel: 'qwen-tts',
      defaultVoice: 'Cherry',
      recommendedVoices: [
        { id: 'Cherry', label: c.dashscopeCherry },
        { id: 'Serena', label: c.dashscopeSerena },
        { id: 'Ethan', label: c.dashscopeEthan },
        { id: 'Chelsie', label: c.dashscopeChelsie },
      ],
      hint: c.dashscopeHint,
    },
    {
      id: 'siliconflow',
      label: c.siliconflowLabel,
      defaultEndpoint: 'https://api.siliconflow.cn/v1/audio/speech',
      defaultModel: 'FunAudioLLM/CosyVoice2-0.5B',
      defaultVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
      recommendedVoices: [
        { id: 'FunAudioLLM/CosyVoice2-0.5B:anna', label: c.siliconflowAnna },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:bella', label: c.siliconflowBella },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:alex', label: c.siliconflowAlex },
        { id: 'FunAudioLLM/CosyVoice2-0.5B:claire', label: c.siliconflowClaire },
      ],
      hint: c.siliconflowHint,
    },
    {
      id: 'custom',
      label: c.customLabel,
      defaultEndpoint: '',
      defaultModel: 'tts-1',
      defaultVoice: 'zh-CN-XiaoxiaoNeural',
      recommendedVoices: [],
      hint: c.customHint,
    },
  ] as const
}

export function getBuiltinEdgeVoices(locale: LocaleId = 'zh-CN'): TtsVoicePreset[] {
  const v = LOCALES[locale].host.tts.voices
  return [
    { id: 'zh-CN-XiaoxiaoNeural', name: v.xiaoxiao, lang: 'zh', gender: 'female' },
    { id: 'zh-CN-YunxiNeural', name: v.yunxi, lang: 'zh', gender: 'male' },
    { id: 'zh-CN-XiaoyiNeural', name: v.xiaoyi, lang: 'zh', gender: 'female' },
    { id: 'zh-CN-YunjianNeural', name: v.yunjian, lang: 'zh', gender: 'male' },
    { id: 'zh-CN-liaoning-XiaobeiNeural', name: v.xiaobei, lang: 'zh', gender: 'female' },
    { id: 'en-US-JennyNeural', name: v.jenny, lang: 'en', gender: 'female' },
    { id: 'en-GB-LibbyNeural', name: v.libby, lang: 'en', gender: 'female' },
    { id: 'en-US-GuyNeural', name: v.guy, lang: 'en', gender: 'male' },
    { id: 'ja-JP-NanamiNeural', name: v.nanami, lang: 'ja', gender: 'female' },
    { id: 'ja-JP-KeitaNeural', name: v.keita, lang: 'ja', gender: 'male' },
  ]
}

export const TTS_CLOUD_PRESETS: readonly TtsCloudProviderPresetMeta[] = getTtsCloudPresets('zh-CN')

export const BUILTIN_EDGE_VOICES: TtsVoicePreset[] = getBuiltinEdgeVoices('zh-CN')

function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Trilingual (zh / en / ja) language & voice resolver:
 * - Routes sentences containing Japanese kana (`/[\u3040-\u30FF]/`) to `ja-JP-NanamiNeural` unless already on a `ja-` voice;
 * - Keeps a single natural Chinese voice when a Chinese passage contains short English technical terms!
 */
export function inferEdgeVoiceForSentence(text: string, preferredVoice: string): { voice: string; lang: string } {
  if (/[\u3040-\u30FF]/.test(text)) {
    if (!preferredVoice.toLowerCase().startsWith('ja-')) {
      return { voice: 'ja-JP-NanamiNeural', lang: 'ja-JP' }
    }
    return { voice: preferredVoice, lang: 'ja-JP' }
  }

  const hanChars = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) ?? []
  const latinTokens = text.match(/[A-Za-z][A-Za-z0-9+#./-]*/g) ?? []
  const latinCharCount = latinTokens.reduce((acc, tok) => acc + tok.length, 0)
  const hasLongLatinPhrase = latinTokens.some((tok) => tok.length > 24)
  const chineseRatio = hanChars.length / Math.max(1, hanChars.length + latinCharCount)

  if (
    hanChars.length === 0 &&
    latinCharCount >= 6 &&
    (preferredVoice.toLowerCase().startsWith('zh-') || preferredVoice.toLowerCase().startsWith('ja-'))
  ) {
    return { voice: 'en-US-JennyNeural', lang: 'en-US' }
  }
  if (
    hanChars.length >= 6 &&
    !hasLongLatinPhrase &&
    (chineseRatio >= 0.35 || latinTokens.length <= Math.max(4, Math.ceil(hanChars.length / 2)))
  ) {
    const langMatch = preferredVoice.match(/^([a-z]{2}-[A-Z]{2})/)
    return { voice: preferredVoice, lang: langMatch ? langMatch[1] : 'zh-CN' }
  }
  const langMatch = preferredVoice.match(/^([a-z]{2}-[A-Z]{2})/)
  return { voice: preferredVoice, lang: langMatch ? langMatch[1] : 'zh-CN' }
}

function ttsError(message: string, statusCode?: number): Error {
  return Object.assign(new Error(message), {
    errorCode: 'tts_unavailable' as const,
    ...(statusCode ? { statusCode } : {}),
  })
}

/**
 * Synthesize via official Cloud Neural Voice APIs or local HTTP TTS gateways:
 * - Official Microsoft Azure Cognitive Services Speech (`tts.speech.microsoft.com` -> authentic Edge Xiaoxiao/Yunxi/Nanami Neural MP3)
 * - OpenAI & SiliconFlow `/v1/audio/speech`
 * - Aliyun Bailian DashScope `qwen-tts` / `cosyvoice`
 * - Local or custom HTTP TTS gateways
 */
async function synthesizeViaHttpsCloud(
  text: string,
  cfg: TtsEngineConfig,
  rate = 1.0,
  locale: LocaleId = 'zh-CN',
): Promise<{ buffer: Buffer; contentType: string }> {
  let endpoint = cfg.httpsEndpoint.trim()
  const isAzureRegionShorthand =
    cfg.httpsPreset === 'azure' && endpoint && !endpoint.startsWith('http') && /^[a-z0-9-]+$/i.test(endpoint)
  if (isAzureRegionShorthand) {
    endpoint = `https://${endpoint.toLowerCase()}.tts.speech.microsoft.com/cognitiveservices/v1`
  }

  if (!endpoint.startsWith('https://') && !endpoint.startsWith('http://')) {
    throw ttsError(translate(locale, 'host.tts.errors.invalidEndpoint'))
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25_000)
  try {
    const apiKey = cfg.httpsApiKey.trim()
    const isAzureSpeech =
      cfg.httpsPreset === 'azure' || endpoint.includes('tts.speech.microsoft.com')

    if (isAzureSpeech) {
      if (!apiKey) {
        throw ttsError(translate(locale, 'host.tts.errors.missingAzureKey'))
      }
      const preferredVoice = cfg.httpsVoice || 'zh-CN-XiaoxiaoNeural'
      const { voice, lang } = inferEdgeVoiceForSentence(text, preferredVoice)
      const ratePct = Math.round((Math.max(0.5, Math.min(2.5, rate)) - 1) * 100)
      const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`
      const ssml = `<speak version='1.0' xml:lang='${lang}'><voice name='${voice}'><prosody rate='${rateStr}'>${escapeSsmlText(text)}</prosody></voice></speak>`

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': apiKey,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': AZURE_OUTPUT_FORMAT,
          'User-Agent': 'ReadingSpaceDSH/0.3',
        },
        body: ssml,
        signal: controller.signal,
      })
      if (!res.ok) {
        const errBody = await res.text().catch(() => '')
        throw ttsError(
          translate(locale, 'host.tts.errors.azureHttpError', {
            status: res.status,
            detail: errBody ? `: ${errBody.slice(0, 140)}` : '',
          }),
        )
      }
      return {
        buffer: Buffer.from(await res.arrayBuffer()),
        contentType: res.headers.get('content-type') || 'audio/mpeg',
      }
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
    }
    if (apiKey) {
      headers.authorization = `Bearer ${apiKey}`
    }

    const isDashScope =
      cfg.httpsPreset === 'dashscope' || endpoint.includes('dashscope.aliyuncs.com')

    let bodyPayload: Record<string, unknown>
    if (isDashScope) {
      bodyPayload = {
        model: cfg.httpsModel || 'qwen-tts',
        input: {
          text,
          voice: cfg.httpsVoice || 'Cherry',
        },
      }
    } else {
      bodyPayload = {
        model: cfg.httpsModel || 'gpt-4o-mini-tts',
        input: text,
        voice: cfg.httpsVoice || 'nova',
        response_format: 'mp3',
        speed: Math.max(0.5, Math.min(2.5, rate)),
      }
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    })

    if (!res.ok) {
      const errBody = await res.text().catch(() => '')
      throw ttsError(
        translate(locale, 'host.tts.errors.apiHttpError', {
          status: res.status,
          detail: errBody ? `: ${errBody.slice(0, 140)}` : '',
        }),
      )
    }

    const contentType = res.headers.get('content-type') || 'audio/mpeg'
    if (contentType.includes('application/json')) {
      const json = (await res.json()) as Record<string, unknown>
      const outputObj = (json.output as Record<string, unknown> | undefined) ?? {}
      const audioObj = (outputObj.audio as Record<string, unknown> | undefined) ?? {}
      const audioUrl =
        (typeof audioObj.url === 'string' ? audioObj.url : undefined) ??
        (typeof outputObj.audio_url === 'string' ? outputObj.audio_url : undefined) ??
        (typeof json.audio_url === 'string' ? json.audio_url : undefined)
      const audioBase64 =
        (typeof audioObj.data === 'string' ? audioObj.data : undefined) ??
        (typeof outputObj.audio_base64 === 'string' ? outputObj.audio_base64 : undefined) ??
        (typeof json.audio === 'string' ? json.audio : undefined)

      if (typeof audioBase64 === 'string' && audioBase64.length > 16) {
        const cleanB64 = audioBase64.replace(/^data:[^;]+;base64,/, '')
        return { buffer: Buffer.from(cleanB64, 'base64'), contentType: 'audio/mpeg' }
      }
      if (typeof audioUrl === 'string' && audioUrl.startsWith('http')) {
        const audioRes = await fetch(audioUrl, { signal: controller.signal })
        const dlType = audioRes.headers.get('content-type') || 'audio/wav'
        return { buffer: Buffer.from(await audioRes.arrayBuffer()), contentType: dlType }
      }
      throw ttsError(translate(locale, 'host.tts.errors.missingAudioInJson'))
    }
    return { buffer: Buffer.from(await res.arrayBuffer()), contentType }
  } finally {
    clearTimeout(timer)
  }
}

export async function synthesizeTtsAudioBuffer(options: {
  text: string
  ttsConfig: TtsEngineConfig
  cacheDir: string
  voiceOverride?: string
  rate?: number
  locale?: LocaleId
}): Promise<{ audioBuffer: Buffer; contentType: string; cached: boolean; providerUsed: 'https' }> {
  const locale: LocaleId = options.locale ?? 'zh-CN'
  const cleanText = options.text.replace(/\s+/g, ' ').trim().slice(0, 1600)
  if (!cleanText) throw ttsError(translate(locale, 'host.tts.errors.emptyText'), 400)

  if (options.ttsConfig.provider !== 'https') {
    throw ttsError(translate(locale, 'host.tts.errors.useEdgeOrCloud'), 400)
  }

  const voiceKey = `${options.ttsConfig.httpsPreset || ''}|${options.ttsConfig.httpsEndpoint}|${options.ttsConfig.httpsModel}|${options.voiceOverride || options.ttsConfig.httpsVoice}`

  const cacheHash = createHash('sha256')
    .update(`v4|https|${voiceKey}|${cleanText}`, 'utf8')
    .digest('hex')
    .slice(0, 28)

  await mkdir(options.cacheDir, { recursive: true })
  const cacheFile = join(options.cacheDir, `${cacheHash}.audio`)
  const cacheMetaFile = join(options.cacheDir, `${cacheHash}.mime`)
  if (existsSync(cacheFile)) {
    const buf = await readFile(cacheFile)
    if (buf.length > 64) {
      const savedMime = existsSync(cacheMetaFile)
        ? (await readFile(cacheMetaFile, 'utf8').catch(() => 'audio/mpeg')).trim() || 'audio/mpeg'
        : 'audio/mpeg'
      return { audioBuffer: buf, contentType: savedMime, cached: true, providerUsed: 'https' }
    }
  }

  const cloudRes = await synthesizeViaHttpsCloud(
    cleanText,
    {
      ...options.ttsConfig,
      httpsVoice: options.voiceOverride || options.ttsConfig.httpsVoice,
    },
    options.rate ?? 1.0,
    locale,
  )

  await writeFile(cacheFile, cloudRes.buffer).catch(() => {})
  await writeFile(cacheMetaFile, cloudRes.contentType, 'utf8').catch(() => {})
  return { audioBuffer: cloudRes.buffer, contentType: cloudRes.contentType, cached: false, providerUsed: 'https' }
}
