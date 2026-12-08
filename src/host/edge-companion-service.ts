import { execFile } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { EdgeCompanionStatus, EdgeCompanionVoiceInfo, LanguagePreference } from '../core/types.ts'
import {
  LOCALES,
  normalizeLocaleId,
  normalizeNavigatorLanguage,
  toIntlLocale,
  translate,
  type LocaleId,
} from '../i18n/engine.ts'
import { getBuiltinEdgeVoices } from './tts-service.ts'

interface CompanionClient {
  id: string
  res: ServerResponse
  isEdgeBrowser: boolean
}

interface PendingUtterance {
  utteranceId: string
  resolve: (res: { spoken: boolean }) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface CompanionUiPrefs {
  buttonDisplayMode?: 'icon' | 'both' | 'text'
  iconStyle?: 'lucide' | 'emoji'
  language?: LanguagePreference
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function resolveCompanionPageLocale(req: IncomingMessage, prefs?: CompanionUiPrefs): LocaleId {
  const fromPref = normalizeLocaleId(prefs?.language)
  if (fromPref) return fromPref
  const pick = (name: string): string | undefined => {
    const v = req.headers[name] ?? req.headers[name.toLowerCase()]
    return Array.isArray(v) ? v[0] : v
  }
  const rsHeader = pick('x-rs-locale')
  const fromRs = normalizeLocaleId(rsHeader) ?? normalizeNavigatorLanguage(rsHeader)
  if (fromRs) return fromRs
  const accept = pick('accept-language')?.split(',')[0]?.split(';')[0]
  const fromAccept = normalizeNavigatorLanguage(accept)
  if (fromAccept) return fromAccept
  return 'zh-CN'
}

function renderEdgeCompanionHtml(token: string, prefs?: CompanionUiPrefs, locale: LocaleId = 'zh-CN'): string {
  const btnMode: 'icon' | 'both' | 'text' =
    prefs?.buttonDisplayMode === 'icon' || prefs?.buttonDisplayMode === 'text' ? prefs.buttonDisplayMode : 'both'
  const iconStyle: 'lucide' | 'emoji' = prefs?.iconStyle === 'emoji' ? 'emoji' : 'lucide'
  const m = LOCALES[locale].host.edgeCompanion
  const jsStrings = {
    activateBtn: m.activateBtn,
    stopBtn: m.stopBtn,
    nonEdgeHintPrefix: m.nonEdgeHintPrefix,
    nonEdgeHintMid: m.nonEdgeHintMid,
    nonEdgeHintSuffix: m.nonEdgeHintSuffix,
    voicesReadyNatural: m.voicesReadyNatural,
    voicesDetectedSystem: m.voicesDetectedSystem,
    speakingPrefix: m.speakingPrefix,
    speakingVoiceWrap: m.speakingVoiceWrap,
    speakingColon: m.speakingColon,
    openQuote: m.openQuote,
    closeQuote: m.closeQuote,
    unsupportedSpeech: m.unsupportedSpeech,
    pausedWaiting: m.pausedWaiting,
    warmupText: m.warmupText,
    statusConnectedEdge: m.statusConnectedEdge,
    statusConnectedBrowser: m.statusConnectedBrowser,
    activateBtnActive: m.activateBtnActive,
    liveReady: m.liveReady,
    beforeUnloadPrompt: m.beforeUnloadPrompt,
    defaultWarmupVoice: locale === 'ja' ? 'Nanami' : locale === 'en' ? 'Jenny' : 'Xiaoxiao',
  }
  return `<!DOCTYPE html>
<html lang="${toIntlLocale(locale)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(m.pageTitle)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #FAF9F6;
      --card: #FFFFFF;
      --ink-1: #1C1917;
      --ink-2: #57534E;
      --ink-3: #78716C;
      --border: rgba(28, 25, 23, 0.11);
      --accent: #0F766E;
      --accent-soft: rgba(15, 118, 110, 0.10);
      --warn: #B45309;
      --warn-soft: rgba(180, 83, 9, 0.10);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #141413;
        --card: #1E1E1C;
        --ink-1: #F5F5F4;
        --ink-2: #D6D3D1;
        --ink-3: #A8A29E;
        --border: rgba(245, 245, 244, 0.12);
        --accent: #2DD4BF;
        --accent-soft: rgba(45, 212, 191, 0.13);
        --warn: #FBBF24;
        --warn-soft: rgba(251, 191, 36, 0.14);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", "Meiryo", sans-serif;
      background: var(--bg);
      color: var(--ink-1);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 26px 28px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.06);
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--accent-soft);
      color: var(--accent);
      width: fit-content;
    }
    .badge.warn {
      background: var(--warn-soft);
      color: var(--warn);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
      display: inline-block;
      flex-shrink: 0;
    }
    h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.6;
      color: var(--ink-2);
    }
    .btn-row {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 4px;
    }
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      border: none;
      border-radius: 10px;
      padding: 11px 18px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: transform 0.1s ease, opacity 0.15s ease;
    }
    button:active { transform: scale(0.98); }
    .btn-primary {
      background: var(--accent);
      color: #FFFFFF;
    }
    @media (prefers-color-scheme: dark) {
      .btn-primary { color: #0F172A; }
    }
    .btn-secondary {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--ink-1);
    }
    .live-box {
      padding: 13px 15px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      font-size: 13px;
      line-height: 1.6;
      color: var(--ink-2);
      min-height: 64px;
      white-space: pre-wrap;
    }
    .voice-meta {
      font-size: 12px;
      color: var(--ink-3);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
  </style>
</head>
<body>
  <div class="card">
    <div id="statusBadge" class="badge warn"><span class="dot"></span><span id="statusText">${escapeHtmlText(m.statusWaiting)}</span></div>
    <h1>${escapeHtmlText(m.heading)}</h1>
    <p id="browserHint">
      ${escapeHtmlText(m.browserHintPrefix)}<strong>${escapeHtmlText(m.browserHintVoices)}</strong>${escapeHtmlText(m.browserHintSuffix)}
    </p>
    <div style="padding:11px 14px;border-radius:10px;background:var(--warn-soft);color:var(--warn);font-size:12.5px;line-height:1.55;font-weight:500;">
      ${escapeHtmlText(m.warningPrefix)}<strong>${escapeHtmlText(m.warningStrong)}</strong>${escapeHtmlText(m.warningSuffix)}
    </div>
    <div class="btn-row">
      <button id="activateBtn" class="btn-primary" type="button" aria-label="${escapeHtmlText(m.activateBtn)}" title="${escapeHtmlText(m.activateBtn)}">${escapeHtmlText(m.activateBtn)}</button>
      <button id="stopBtn" class="btn-secondary" type="button" aria-label="${escapeHtmlText(m.stopBtn)}" title="${escapeHtmlText(m.stopBtn)}" style="display:none">${escapeHtmlText(m.stopBtn)}</button>
    </div>
    <div class="live-box" id="liveBox">${escapeHtmlText(m.liveInitial)}</div>
    <div class="voice-meta">
      <span id="voiceCount">${escapeHtmlText(m.voiceDetecting)}</span>
      <span>${escapeHtmlText(m.loopbackOnly)}</span>
    </div>
  </div>

  <script>
    (function() {
      const TOKEN = ${JSON.stringify(token)};
      const BTN_MODE = ${JSON.stringify(btnMode)};
      const ICON_STYLE = ${JSON.stringify(iconStyle)};
      const L = ${JSON.stringify(jsStrings)};
      const isEdge = /Edg\\//i.test(navigator.userAgent || '');
      const statusBadge = document.getElementById('statusBadge');
      const statusText = document.getElementById('statusText');
      const browserHint = document.getElementById('browserHint');
      const activateBtn = document.getElementById('activateBtn');
      const stopBtn = document.getElementById('stopBtn');
      const liveBox = document.getElementById('liveBox');
      const voiceCount = document.getElementById('voiceCount');

      function fmt(tpl, params) {
        return String(tpl).replace(/\\{([A-Za-z0-9_]+)\\}/g, function(w, k) {
          return k in params ? String(params[k]) : w;
        });
      }

      function buildBtnIconHtml(kind) {
        if (ICON_STYLE === 'emoji') {
          const cp = kind === 'stop' ? 0x23f9 : (kind === 'check' ? 0x2713 : 0x1f50a);
          return '<span aria-hidden="true" style="line-height:1">' + String.fromCodePoint(cp) + '</span>';
        }
        if (kind === 'stop') {
          return '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
        }
        if (kind === 'check') {
          return '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
        }
        return '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
      }

      function renderBtnContent(btn, kind, labelText) {
        if (!btn) return;
        btn.setAttribute('aria-label', labelText);
        btn.setAttribute('title', labelText);
        if (BTN_MODE === 'icon') {
          btn.innerHTML = buildBtnIconHtml(kind);
        } else if (BTN_MODE === 'text') {
          btn.textContent = labelText;
        } else {
          btn.innerHTML = buildBtnIconHtml(kind) + '<span></span>';
          const sp = btn.querySelector('span:last-child');
          if (sp) sp.textContent = labelText;
        }
      }

      renderBtnContent(activateBtn, 'activate', L.activateBtn);
      renderBtnContent(stopBtn, 'stop', L.stopBtn);

      let activated = false;
      let audioCtx = null;
      let currentUtteranceId = null;
      let safetyTimer = null;
      let speakDelayTimer = null;

      if (!isEdge) {
        browserHint.textContent = '';
        browserHint.appendChild(document.createTextNode(L.nonEdgeHintPrefix));
        const st = document.createElement('strong');
        st.textContent = 'Microsoft Edge';
        browserHint.appendChild(st);
        browserHint.appendChild(document.createTextNode(L.nonEdgeHintMid));
        const cd = document.createElement('code');
        cd.textContent = 'Online (Natural)';
        browserHint.appendChild(cd);
        browserHint.appendChild(document.createTextNode(L.nonEdgeHintSuffix));
      }

      function voicePriorityRank(v) {
        const name = String(v.name || '');
        const lang = String(v.lang || '').toLowerCase();
        let score = 0;
        if (/online\\s*\\(natural\\)/i.test(name)) score += 1000;
        if (lang === 'zh-cn') score += 500;
        else if (lang.startsWith('zh')) score += 150;
        else if (lang === 'en-us') score += 300;
        else if (lang.startsWith('en')) score += 200;
        else if (lang === 'ja-jp') score += 300;
        else if (lang.startsWith('ja')) score += 200;
        if (/xiaoxiao/i.test(name)) score += 90;
        else if (/yunxi/i.test(name)) score += 80;
        else if (/xiaoyi|yunjian/i.test(name)) score += 70;
        else if (/nanami|keita/i.test(name)) score += 75;
        else if (/jenny|aria/i.test(name)) score += 60;
        return score;
      }

      function mapVoicesPayload() {
        if (!('speechSynthesis' in window)) return [];
        const raw = window.speechSynthesis.getVoices() || [];
        const relevant = raw.filter(v => /^(zh|en|ja)/i.test(v.lang || ''));
        relevant.sort((a, b) => voicePriorityRank(b) - voicePriorityRank(a));
        const naturalCount = relevant.filter(v => /online\\s*\\(natural\\)/i.test(v.name)).length;
        voiceCount.textContent = naturalCount > 0
          ? fmt(L.voicesReadyNatural, { naturalCount, totalCount: relevant.length })
          : fmt(L.voicesDetectedSystem, { totalCount: relevant.length });
        return relevant.slice(0, 60).map(v => ({
          id: v.name,
          name: v.name
            .replace(/^Microsoft\\s+/i, '')
            .replace(/\\s+Online\\s*\\(Natural\\)\\s*-\\s*/i, ' · Edge TTS · '),
          lang: /^ja/i.test(v.lang) ? 'ja' : (/^zh/i.test(v.lang) ? 'zh' : 'en'),
          gender: /(yunxi|yunjian|yunyang|guy|christopher|eric|ryan|keita|daichi|naoki)/i.test(v.name) ? 'male' : 'female',
          natural: /online\\s*\\(natural\\)/i.test(v.name)
        }));
      }

      async function reportVoices() {
        const voices = mapVoicesPayload();
        try {
          await fetch('/voices?token=' + encodeURIComponent(TOKEN), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              activated,
              isEdgeBrowser: isEdge,
              voices
            })
          });
        } catch (_) {}
      }

      if ('speechSynthesis' in window) {
        mapVoicesPayload();
        window.speechSynthesis.onvoiceschanged = () => {
          void reportVoices();
        };
      }

      function startSilentKeepAlive() {
        try {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx) return;
          if (!audioCtx) audioCtx = new Ctx();
          if (audioCtx.state === 'suspended') void audioCtx.resume();
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          gain.gain.value = 0.00002;
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start();
        } catch (_) {}
      }

      function pickBestVoice(text, preferredVoice) {
        const all = ('speechSynthesis' in window) ? (window.speechSynthesis.getVoices() || []) : [];
        if (!all.length) return null;

        const hasJapaneseKana = /[\\u3040-\\u30ff]/.test(text);
        const hanChars = (text.match(/[\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff]/g) || []).length;
        const latinTokens = (text.match(/[A-Za-z][A-Za-z0-9+#./-]*/g) || []);
        const latinChars = latinTokens.reduce((s, t) => s + t.length, 0);
        const pureEnglishSentence = !hasJapaneseKana && hanChars === 0 && latinChars >= 6;

        const pref = String(preferredVoice || 'Xiaoxiao').toLowerCase();
        const shortToken = pref
          .replace(/^microsoft\\s+/i, '')
          .replace(/^zh-cn-|^zh-tw-|^zh-hk-|^en-us-|^en-gb-|^ja-jp-/i, '')
          .replace(/neural$/i, '')
          .split(/[\\s·(-]/)[0]
          .trim();

        if (!pureEnglishSentence && (!hasJapaneseKana || pref.startsWith('ja') || pref.includes('nanami') || pref.includes('keita'))) {
          const exact = all.find(v => v.name === preferredVoice || v.voiceURI === preferredVoice);
          if (exact) return exact;
        }

        const targetLangPrefix = hasJapaneseKana
          ? 'ja'
          : (pureEnglishSentence ? 'en' : (hanChars > 0 ? 'zh' : (pref.startsWith('ja') ? 'ja' : (pref.startsWith('en') ? 'en' : 'zh'))));
        const pool = all.filter(v => (v.lang || '').toLowerCase().startsWith(targetLangPrefix));
        const candidates = pool.length ? pool : all;

        const score = (v) => {
          const n = (v.name + ' ' + v.voiceURI).toLowerCase();
          const lang = (v.lang || '').toLowerCase();
          let s = 0;
          if (/online\\s*\\(natural\\)/.test(n)) s += 300;
          if (!pureEnglishSentence && shortToken && n.includes(shortToken)) s += 180;
          if (targetLangPrefix === 'zh' && lang === 'zh-cn') s += 120;
          if (targetLangPrefix === 'ja' && lang === 'ja-jp') s += 120;
          if (targetLangPrefix === 'en' && lang === 'en-us') s += 90;
          if (targetLangPrefix === 'ja' && (n.includes('nanami') || n.includes('keita'))) s += 85;
          if (pureEnglishSentence && (n.includes('jenny') || n.includes('aria') || n.includes('guy'))) s += 80;
          if (targetLangPrefix === 'zh' && (n.includes('xiaoxiao') || n.includes('yunxi'))) s += 70;
          return s;
        };
        candidates.sort((a, b) => score(b) - score(a));
        return candidates[0] || null;
      }

      async function postCallback(utteranceId, status, error) {
        if (!utteranceId) return;
        try {
          await fetch('/callback?token=' + encodeURIComponent(TOKEN), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ utteranceId, status, error })
          });
        } catch (_) {}
      }

      function dispatchUtteranceNow(cmd) {
        currentUtteranceId = cmd.utteranceId;
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch (_) {}

        const utter = new SpeechSynthesisUtterance(cmd.text);
        const chosen = pickBestVoice(cmd.text, cmd.voice);
        if (chosen) {
          utter.voice = chosen;
          utter.lang = chosen.lang || 'zh-CN';
        } else {
          utter.lang = /[\\u3040-\\u30ff]/.test(cmd.text)
            ? 'ja-JP'
            : (/[\\u4e00-\\u9fa5]/.test(cmd.text) ? 'zh-CN' : 'en-US');
        }
        utter.rate = Math.max(0.5, Math.min(2.2, Number(cmd.rate) || 1.0));
        utter.volume = 1.0;

        const chosenShort = chosen ? chosen.name.replace(/^Microsoft\\s+/i, '').split(' - ')[0] : '';
        liveBox.textContent = L.speakingPrefix
          + (chosenShort ? fmt(L.speakingVoiceWrap, { voice: chosenShort }) : '')
          + L.speakingColon + '\\n' + L.openQuote + cmd.text + L.closeQuote;
        stopBtn.style.display = 'inline-block';

        let settled = false;
        const finish = (status, errMsg) => {
          if (settled) return;
          settled = true;
          if (safetyTimer) {
            clearTimeout(safetyTimer);
            safetyTimer = null;
          }
          if (currentUtteranceId === cmd.utteranceId) {
            currentUtteranceId = null;
            stopBtn.style.display = 'none';
          }
          void postCallback(cmd.utteranceId, status, errMsg);
        };

        utter.onend = () => finish('ended');
        utter.onerror = (ev) => {
          if (ev && (ev.error === 'interrupted' || ev.error === 'canceled')) {
            finish('ended');
          } else {
            finish('error', (ev && ev.error) || 'speechSynthesis error');
          }
        };

        safetyTimer = setTimeout(() => finish('ended'), Math.max(15000, cmd.text.length * 450));
        window.speechSynthesis.speak(utter);
      }

      function handleSpeakCommand(cmd) {
        if (!('speechSynthesis' in window)) {
          void postCallback(cmd.utteranceId, 'error', L.unsupportedSpeech);
          return;
        }
        if (safetyTimer) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        if (speakDelayTimer) {
          clearTimeout(speakDelayTimer);
          speakDelayTimer = null;
        }
        if (audioCtx && audioCtx.state === 'suspended') {
          try { void audioCtx.resume(); } catch (_) {}
        }

        // Chromium workaround: only call cancel() if currently speaking/pending, then wait 45ms before speak()
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          try { window.speechSynthesis.cancel(); } catch (_) {}
          speakDelayTimer = setTimeout(() => {
            speakDelayTimer = null;
            dispatchUtteranceNow(cmd);
          }, 45);
        } else {
          dispatchUtteranceNow(cmd);
        }
      }

      function connectSse() {
        const es = new EventSource('/events?token=' + encodeURIComponent(TOKEN) + '&edge=' + (isEdge ? '1' : '0'));
        es.addEventListener('speak', (ev) => {
          try {
            const data = JSON.parse(ev.data);
            handleSpeakCommand(data);
          } catch (_) {}
        });
        es.addEventListener('stop', () => {
          if (safetyTimer) {
            clearTimeout(safetyTimer);
            safetyTimer = null;
          }
          if (speakDelayTimer) {
            clearTimeout(speakDelayTimer);
            speakDelayTimer = null;
          }
          currentUtteranceId = null;
          stopBtn.style.display = 'none';
          try { window.speechSynthesis.cancel(); } catch (_) {}
          liveBox.textContent = L.pausedWaiting;
        });
        es.onopen = () => {
          void reportVoices();
        };
      }

      activateBtn.addEventListener('click', () => {
        activated = true;
        startSilentKeepAlive();
        if ('speechSynthesis' in window) {
          try {
            if (window.speechSynthesis.paused) window.speechSynthesis.resume();
            window.speechSynthesis.cancel();
            setTimeout(() => {
              const warm = new SpeechSynthesisUtterance(L.warmupText);
              const v = pickBestVoice(L.warmupText, L.defaultWarmupVoice);
              if (v) warm.voice = v;
              warm.volume = 0.9;
              warm.rate = 1.1;
              window.speechSynthesis.speak(warm);
            }, 40);
          } catch (_) {}
        }
        statusBadge.className = 'badge';
        statusText.textContent = isEdge ? L.statusConnectedEdge : L.statusConnectedBrowser;
        renderBtnContent(activateBtn, 'check', L.activateBtnActive);
        liveBox.textContent = L.liveReady;
        void reportVoices();
      });

      stopBtn.addEventListener('click', () => {
        const id = currentUtteranceId;
        currentUtteranceId = null;
        stopBtn.style.display = 'none';
        try { window.speechSynthesis.cancel(); } catch (_) {}
        if (id) void postCallback(id, 'ended');
      });

      window.addEventListener('beforeunload', (ev) => {
        if (activated) {
          ev.preventDefault();
          ev.returnValue = L.beforeUnloadPrompt;
        }
      });

      connectSse();
      void reportVoices();
    })();
  </script>
</body>
</html>`
}

function readSmallBody(req: IncomingMessage, maxBytes = 256 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) {
        rejectPromise(new Error('Payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolvePromise({})
        return
      }
      try {
        const parsed = JSON.parse(raw)
        resolvePromise(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {})
      } catch {
        resolvePromise({})
      }
    })
    req.on('error', rejectPromise)
  })
}

export class EdgeVoiceCompanionHub {
  private server: Server | null = null
  private port = 0
  private readonly token = randomBytes(16).toString('hex')
  private readonly clients = new Map<string, CompanionClient>()
  private activated = false
  private isEdgeBrowser = false
  private reportedVoices: EdgeCompanionVoiceInfo[] = []
  private pending: PendingUtterance | null = null
  private readonly getUiPrefs?: () => CompanionUiPrefs

  constructor(getUiPrefs?: () => CompanionUiPrefs) {
    this.getUiPrefs = getUiPrefs
  }

  async ensureServer(): Promise<string> {
    if (this.server && this.port > 0) {
      return this.getCompanionUrl()
    }
    const srv = createServer((req, res) => {
      void this.handleRequest(req, res)
    })
    await new Promise<void>((resolvePromise, rejectPromise) => {
      srv.once('error', rejectPromise)
      srv.listen(0, '127.0.0.1', () => {
        srv.off('error', rejectPromise)
        resolvePromise()
      })
    })
    const addr = srv.address() as AddressInfo | null
    this.port = addr?.port ?? 0
    this.server = srv
    return this.getCompanionUrl()
  }

  getCompanionUrl(): string {
    if (!this.server || this.port <= 0) return ''
    return `http://127.0.0.1:${this.port}/companion?token=${this.token}`
  }

  getStatus(locale: LocaleId = 'zh-CN'): EdgeCompanionStatus {
    const defaultVoices: EdgeCompanionVoiceInfo[] = getBuiltinEdgeVoices(locale).map((v) => ({
      id: v.id,
      name: v.name,
      lang: v.lang,
      gender: v.gender,
      natural: true,
    }))
    return {
      running: Boolean(this.server && this.port > 0),
      companionUrl: this.getCompanionUrl(),
      connectedClients: this.clients.size,
      activated: this.activated && this.clients.size > 0,
      isEdgeBrowser: this.isEdgeBrowser && this.clients.size > 0,
      voices: this.reportedVoices.length > 0 ? this.reportedVoices : defaultVoices,
    }
  }

  isReadyToSpeak(): boolean {
    return this.activated && this.clients.size > 0
  }

  async openInMicrosoftEdge(locale: LocaleId = 'zh-CN'): Promise<{
    opened: boolean
    companionUrl: string
    status: EdgeCompanionStatus
    message: string
  }> {
    const companionUrl = await this.ensureServer()
    const platform = process.platform

    const launchCmd = (): Promise<boolean> =>
      new Promise((resolvePromise) => {
        if (platform === 'darwin') {
          execFile('open', ['-a', 'Microsoft Edge', companionUrl], (err) => {
            resolvePromise(!err)
          })
        } else if (platform === 'win32') {
          execFile('cmd', ['/c', 'start', '', 'msedge', companionUrl], (err) => {
            resolvePromise(!err)
          })
        } else {
          execFile('microsoft-edge', [companionUrl], (err) => {
            if (!err) {
              resolvePromise(true)
              return
            }
            execFile('microsoft-edge-stable', [companionUrl], (err2) => {
              resolvePromise(!err2)
            })
          })
        }
      })

    const opened = await launchCmd()
    return {
      opened,
      companionUrl,
      status: this.getStatus(locale),
      message: opened
        ? translate(locale, 'host.edgeCompanion.openedMessage')
        : translate(locale, 'host.edgeCompanion.openFailedMessage'),
    }
  }

  async speakSentence(
    options: { text: string; voice?: string; rate?: number },
    signal?: AbortSignal,
    locale: LocaleId = 'zh-CN',
  ): Promise<{ spoken: boolean }> {
    const cleanText = options.text.replace(/\s+/g, ' ').trim()
    if (!cleanText) return { spoken: true }
    if (!this.isReadyToSpeak()) {
      throw Object.assign(new Error(translate(locale, 'host.edgeCompanion.notActiveError')), {
        code: 'EDGE_COMPANION_NOT_ACTIVE',
        errorCode: 'tts_unavailable' as const,
      })
    }

    this.cancelPending('interrupted')
    const utteranceId = randomUUID()

    return new Promise<{ spoken: boolean }>((resolvePromise, rejectPromise) => {
      const onAbort = () => {
        if (this.pending?.utteranceId === utteranceId) {
          this.pending = null
          this.broadcastEvent('stop', {})
        }
        clearTimeout(timer)
        rejectPromise(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
      }

      if (signal?.aborted) {
        onAbort()
        return
      }
      signal?.addEventListener('abort', onAbort, { once: true })

      const timeoutMs = Math.max(18_000, cleanText.length * 500)
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort)
        if (this.pending?.utteranceId === utteranceId) {
          this.pending = null
        }
        resolvePromise({ spoken: true })
      }, timeoutMs)

      this.pending = {
        utteranceId,
        timer,
        resolve: (val) => {
          signal?.removeEventListener('abort', onAbort)
          clearTimeout(timer)
          resolvePromise(val)
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort)
          clearTimeout(timer)
          rejectPromise(err)
        },
      }

      this.broadcastEvent('speak', {
        utteranceId,
        text: cleanText,
        voice: options.voice || 'zh-CN-XiaoxiaoNeural',
        rate: options.rate ?? 1.0,
      })
    })
  }

  stopSpeaking(): void {
    this.cancelPending('stopped')
    this.broadcastEvent('stop', {})
  }

  async stop(): Promise<void> {
    this.cancelPending('shutdown')
    for (const c of this.clients.values()) {
      try {
        c.res.end()
      } catch {
        /* ignore */
      }
    }
    this.clients.clear()
    this.activated = false
    const srv = this.server
    this.server = null
    this.port = 0
    if (!srv) return
    await new Promise<void>((r) => {
      try {
        srv.close(() => r())
      } catch {
        r()
      }
    })
  }

  private cancelPending(reason: string): void {
    if (!this.pending) return
    const cur = this.pending
    this.pending = null
    clearTimeout(cur.timer)
    if (reason === 'interrupted' || reason === 'stopped') {
      cur.resolve({ spoken: false })
    } else {
      cur.reject(new Error(`Edge TTS utterance cancelled: ${reason}`))
    }
  }

  private broadcastEvent(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    for (const [id, client] of this.clients.entries()) {
      if (client.res.writableEnded || client.res.destroyed) {
        this.clients.delete(id)
        continue
      }
      try {
        client.res.write(payload)
      } catch {
        this.clients.delete(id)
      }
    }
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url || '/', `http://127.0.0.1:${this.port || 80}`)
    const queryToken = url.searchParams.get('token') || req.headers['x-rs-companion-token'] || ''
    if (queryToken !== this.token) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Forbidden: invalid token')
      return
    }

    if (req.method === 'GET' && url.pathname === '/companion') {
      const prefs = this.getUiPrefs?.()
      const pageLocale = resolveCompanionPageLocale(req, prefs)
      const html = renderEdgeCompanionHtml(this.token, prefs, pageLocale)
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(html)
      return
    }

    if (req.method === 'GET' && url.pathname === '/events') {
      const clientId = randomUUID()
      const isEdge = url.searchParams.get('edge') === '1' || /Edg\//i.test(String(req.headers['user-agent'] || ''))
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      })
      res.write(`event: connected\ndata: ${JSON.stringify({ clientId })}\n\n`)
      this.clients.set(clientId, { id: clientId, res, isEdgeBrowser: isEdge })
      if (isEdge) this.isEdgeBrowser = true

      req.on('close', () => {
        this.clients.delete(clientId)
        if (this.clients.size === 0) {
          this.activated = false
          this.isEdgeBrowser = false
          this.cancelPending('client_disconnected')
        } else {
          this.isEdgeBrowser = Array.from(this.clients.values()).some((c) => c.isEdgeBrowser)
        }
      })
      return
    }

    if (req.method === 'POST' && url.pathname === '/voices') {
      const body = await readSmallBody(req)
      if (typeof body.activated === 'boolean') {
        this.activated = body.activated
      }
      if (typeof body.isEdgeBrowser === 'boolean') {
        this.isEdgeBrowser = body.isEdgeBrowser
      }
      if (Array.isArray(body.voices) && body.voices.length > 0) {
        const parsed: EdgeCompanionVoiceInfo[] = []
        for (const item of body.voices) {
          if (!item || typeof item !== 'object') continue
          const r = item as Record<string, unknown>
          const id = String(r.id || '').trim()
          const name = String(r.name || id).trim()
          if (!id) continue
          parsed.push({
            id,
            name,
            lang: r.lang === 'ja' ? 'ja' : r.lang === 'en' ? 'en' : 'zh',
            gender: r.gender === 'male' ? 'male' : 'female',
            natural: Boolean(r.natural),
          })
        }
        if (parsed.length > 0) {
          this.reportedVoices = parsed
        }
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: true }))
      return
    }

    if (req.method === 'POST' && url.pathname === '/callback') {
      const body = await readSmallBody(req)
      const utteranceId = String(body.utteranceId || '')
      const status = String(body.status || 'ended')
      if (this.pending && this.pending.utteranceId === utteranceId) {
        const cur = this.pending
        this.pending = null
        if (status === 'error') {
          cur.reject(new Error(String(body.error || 'Edge TTS speech error')))
        } else {
          cur.resolve({ spoken: true })
        }
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: true }))
      return
    }

    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: false, error: 'Not found' }))
  }
}
