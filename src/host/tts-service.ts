import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TtsCloudPresetId, TtsEngineConfig } from '../core/types.ts'

const AZURE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3'

export interface TtsVoicePreset {
  id: string
  name: string
  lang: 'zh' | 'en'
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

export const TTS_CLOUD_PRESETS: readonly TtsCloudProviderPresetMeta[] = [
  {
    id: 'azure',
    label: '微软 Azure 官方神经语音 (晓晓 / 云希 Edge 原版)',
    defaultEndpoint: 'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1',
    defaultModel: 'azure-neural-24khz',
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
    recommendedVoices: [
      { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓 · 温暖自然女声 (Edge 同款)' },
      { id: 'zh-CN-YunxiNeural', label: '云希 · 清朗沉稳男声 (Edge 同款)' },
      { id: 'zh-CN-XiaoyiNeural', label: '晓伊 · 轻快知性女声' },
      { id: 'zh-CN-YunjianNeural', label: '云健 · 浑厚播音男声' },
      { id: 'en-US-JennyNeural', label: 'Jenny · 美式自然女声' },
      { id: 'en-GB-LibbyNeural', label: 'Libby · 英式清亮女声' },
    ],
    hint: '微软官方正版 Edge 同源神经语音（Azure Speech 含每月 50 万字符免费额度）；将网址中的 eastasia 替换为你的资源区域并填入 Speech Key 即可稳定发声',
  },
  {
    id: 'openai',
    label: 'OpenAI 兼容接口 (/v1/audio/speech)',
    defaultEndpoint: 'https://api.openai.com/v1/audio/speech',
    defaultModel: 'gpt-4o-mini-tts',
    defaultVoice: 'nova',
    recommendedVoices: [
      { id: 'nova', label: 'Nova · 清亮自然女声' },
      { id: 'alloy', label: 'Alloy · 均衡中性声线' },
      { id: 'shimmer', label: 'Shimmer · 温润柔和女声' },
      { id: 'echo', label: 'Echo · 沉稳男声' },
      { id: 'onyx', label: 'Onyx · 浑厚播音男声' },
    ],
    hint: '支持 OpenAI 官方及所有兼容 /v1/audio/speech 协议的 AI API 网关或本地语音服务',
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 Qwen-TTS / CosyVoice',
    defaultEndpoint: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    defaultModel: 'qwen-tts',
    defaultVoice: 'Cherry',
    recommendedVoices: [
      { id: 'Cherry', label: 'Cherry · 甜美自然中英双语' },
      { id: 'Serena', label: 'Serena · 知性温柔女声' },
      { id: 'Ethan', label: 'Ethan · 阳光清爽男声' },
      { id: 'Chelsie', label: 'Chelsie · 灵动叙事女声' },
    ],
    hint: '填入阿里云百炼 DashScope API Key (sk-...)，支持 qwen-tts / qwen3-tts-flash 等模型',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow (CosyVoice2)',
    defaultEndpoint: 'https://api.siliconflow.cn/v1/audio/speech',
    defaultModel: 'FunAudioLLM/CosyVoice2-0.5B',
    defaultVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
    recommendedVoices: [
      { id: 'FunAudioLLM/CosyVoice2-0.5B:anna', label: 'Anna · 沉稳自然女声' },
      { id: 'FunAudioLLM/CosyVoice2-0.5B:bella', label: 'Bella · 温柔灵动女声' },
      { id: 'FunAudioLLM/CosyVoice2-0.5B:alex', label: 'Alex · 清晰磁性男声' },
      { id: 'FunAudioLLM/CosyVoice2-0.5B:claire', label: 'Claire · 舒缓知性女声' },
    ],
    hint: '填入 SiliconFlow API Key，走标准 /v1/audio/speech 二进制音频流',
  },
  {
    id: 'custom',
    label: '自定义 / 本地 HTTP 语音网关',
    defaultEndpoint: '',
    defaultModel: 'tts-1',
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
    recommendedVoices: [],
    hint: '支持接入本地自建 TTS 网关（如 http://127.0.0.1:...）或任意返回音频流 / JSON audio_url 的接口',
  },
] as const

export const BUILTIN_EDGE_VOICES: TtsVoicePreset[] = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 · 温暖自然女声 (推荐)', lang: 'zh', gender: 'female' },
  { id: 'zh-CN-YunxiNeural', name: '云希 · 清朗沉稳男声', lang: 'zh', gender: 'male' },
  { id: 'zh-CN-XiaoyiNeural', name: '晓伊 · 轻快知性女声', lang: 'zh', gender: 'female' },
  { id: 'zh-CN-YunjianNeural', name: '云健 · 浑厚纪实男声', lang: 'zh', gender: 'male' },
  { id: 'zh-CN-liaoning-XiaobeiNeural', name: '晓北 · 亲切自然女声', lang: 'zh', gender: 'female' },
  { id: 'en-US-JennyNeural', name: 'Jenny · 美式自然女声', lang: 'en', gender: 'female' },
  { id: 'en-GB-LibbyNeural', name: 'Libby · 英式清亮女声', lang: 'en', gender: 'female' },
  { id: 'en-US-GuyNeural', name: 'Guy · 美式沉稳男声', lang: 'en', gender: 'male' },
]

function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Bilingual language & voice resolver ported from `readingspace-web/src/shared/edge-tts-settings.ts`:
 * Keeps a single natural Chinese voice when a Chinese passage contains short English technical terms!
 */
export function inferEdgeVoiceForSentence(text: string, preferredVoice: string): { voice: string; lang: string } {
  const hanChars = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) ?? []
  const latinTokens = text.match(/[A-Za-z][A-Za-z0-9+#./-]*/g) ?? []
  const latinCharCount = latinTokens.reduce((acc, tok) => acc + tok.length, 0)
  const hasLongLatinPhrase = latinTokens.some((tok) => tok.length > 24)
  const chineseRatio = hanChars.length / Math.max(1, hanChars.length + latinCharCount)

  if (
    hanChars.length === 0 &&
    latinCharCount >= 6 &&
    preferredVoice.toLowerCase().startsWith('zh-')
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

/**
 * Synthesize via official Cloud Neural Voice APIs or local HTTP TTS gateways:
 * - Official Microsoft Azure Cognitive Services Speech (`tts.speech.microsoft.com` -> authentic Edge Xiaoxiao/Yunxi Neural MP3)
 * - OpenAI & SiliconFlow `/v1/audio/speech`
 * - Aliyun Bailian DashScope `qwen-tts` / `cosyvoice`
 * - Local or custom HTTP TTS gateways
 */
async function synthesizeViaHttpsCloud(
  text: string,
  cfg: TtsEngineConfig,
  rate = 1.0,
): Promise<{ buffer: Buffer; contentType: string }> {
  let endpoint = cfg.httpsEndpoint.trim()
  const isAzureRegionShorthand =
    cfg.httpsPreset === 'azure' && endpoint && !endpoint.startsWith('http') && /^[a-z0-9-]+$/i.test(endpoint)
  if (isAzureRegionShorthand) {
    endpoint = `https://${endpoint.toLowerCase()}.tts.speech.microsoft.com/cognitiveservices/v1`
  }

  if (!endpoint.startsWith('https://') && !endpoint.startsWith('http://')) {
    throw new Error('请先在设置中填写有效的语音 API 地址（或点击预设自动填入）')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25_000)
  try {
    const apiKey = cfg.httpsApiKey.trim()
    const isAzureSpeech =
      cfg.httpsPreset === 'azure' || endpoint.includes('tts.speech.microsoft.com')

    if (isAzureSpeech) {
      if (!apiKey) {
        throw new Error('请先在设置中填写微软 Azure Speech 密钥 (Ocp-Apim-Subscription-Key)')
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
        throw new Error(`Azure 语音接口返回 HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`)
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
      throw new Error(`AI 语音 API 返回 HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`)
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
      throw new Error('语音 API 返回 JSON 中未找到音频流或音频链接')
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
}): Promise<{ audioBuffer: Buffer; contentType: string; cached: boolean; providerUsed: 'https' }> {
  const cleanText = options.text.replace(/\s+/g, ' ').trim().slice(0, 1600)
  if (!cleanText) throw new Error('朗读文本为空')

  if (options.ttsConfig.provider !== 'https') {
    throw Object.assign(
      new Error('Edge TTS 语音请通过本机 Microsoft Edge 浏览器语音服务或原生语音播报，或切换至云端语音 API'),
      { statusCode: 400 },
    )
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
  )

  await writeFile(cacheFile, cloudRes.buffer).catch(() => {})
  await writeFile(cacheMetaFile, cloudRes.contentType, 'utf8').catch(() => {})
  return { audioBuffer: cloudRes.buffer, contentType: cloudRes.contentType, cached: false, providerUsed: 'https' }
}
