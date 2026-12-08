import type { ExactLocaleSchema } from '../../types.ts'
import type { host as zhHost } from '../zh-CN/host.ts'

export const host = {
  index: {
    preStepShowMenu:
      'An interactive ReadingSpace action menu will appear at the end of this reply. Guide the user in one sentence to click an action in the menu without calling tools.',
    preStepPanelsDisabled:
      'In-reply ReadingSpace action panels are turned off. Let the user know in one sentence that they can re-enable them under DSH Chat Integration or perform the action in the workbench.',
    preStepToolsDisabled:
      'The user used a ReadingSpace chat alias, but AI ReadingSpace tools are currently disabled. Let the user know they can do this manually, and do not use other tools to bypass this setting.',
    preStepAliasUsed: 'The user invoked a ReadingSpace chat alias.',
  },

  rawRoutes: {
    obsidianMountBackupForbidden:
      'Currently in external Obsidian vault mount mode. Switch back to the standalone DSH library before importing a backup.',
    backupTooLarge: 'Backup file exceeds the 512 MB limit',
    backupEmptyFile: 'Uploaded backup file is empty',
  },

  edgeCompanion: {
    pageTitle: 'ReadingSpace · Edge TTS Speech Service',
    statusWaiting: 'Waiting for click to activate speech authorization',
    heading: 'ReadingSpace · Edge TTS Speech Service',
    browserHintPrefix:
      'Keep this Microsoft Edge tab open in the background (you may minimize the window) so DeepSeek Harness can stream native Edge TTS ',
    browserHintVoices: 'Xiaoxiao / Yunxi / Nanami Online (Natural)',
    browserHintSuffix: ' voices with zero API keys and sentence-level sync.',
    warningPrefix: 'Important: while listening, ',
    warningStrong: 'avoid closing Microsoft Edge or this tab',
    warningSuffix:
      ' (minimizing the window is fine). Closing the browser or this tab disconnects the speech service immediately, and you will need to reconnect from DeepSeek Harness.',
    activateBtn: 'Activate Edge TTS Speech',
    stopBtn: 'Stop Speaking',
    liveInitial:
      'Click the button above once to authorize browser speech, then switch back to DeepSeek Harness to start audio playback.',
    voiceDetecting: 'Detecting built-in Edge TTS voices in this browser...',
    loopbackOnly: 'Localhost 127.0.0.1 loopback only',
    nonEdgeHintPrefix: 'Note: this browser is not ',
    nonEdgeHintMid: '. Copy this page URL and open it in Microsoft Edge to unlock Microsoft ',
    nonEdgeHintSuffix: ' Xiaoxiao / Yunxi / Nanami Edge TTS voices.',
    voicesReadyNatural: '{naturalCount} Microsoft Edge TTS voices ready ({totalCount} ZH/EN/JA voices total)',
    voicesDetectedSystem: '{totalCount} system voices detected',
    speakingPrefix: 'Speaking',
    speakingVoiceWrap: ' ({voice})',
    speakingColon: ':',
    openQuote: '"',
    closeQuote: '"',
    unsupportedSpeech: 'This browser does not support speechSynthesis',
    pausedWaiting: 'Playback paused, waiting for next utterance...',
    warmupText: 'Edge speech connected',
    statusConnectedEdge: 'Connected · Microsoft Edge TTS Online',
    statusConnectedBrowser: 'Connected · Browser Speech Service Online',
    activateBtnActive: 'Edge TTS Active (keep this tab open)',
    liveReady:
      'Edge TTS speech service is ready. Switch back to DeepSeek Harness and click Read Aloud or Preview Voice to play clearly through this tab.',
    beforeUnloadPrompt:
      'Closing this tab will disconnect ReadingSpace Edge TTS speech service. Close anyway?',
    openedMessage:
      'Opened the speech service page in Microsoft Edge. Click "Activate Edge TTS Speech" once on that page to use Xiaoxiao / Yunxi / Nanami voices.',
    openFailedMessage:
      'Could not open Microsoft Edge automatically (verify Edge is installed, or click "Copy Service URL" and paste it into Edge).',
    notActiveError: 'Local Edge TTS speech service is not connected or activated yet',
  },

  epub: {
    invalidMissingContainer: 'Invalid EPUB file: missing META-INF/container.xml',
    invalidMissingOpfPath: 'Invalid EPUB file: OPF rootfile path not found',
    invalidMissingOpfFile: 'Invalid EPUB file: {path} not found',
    chapterFallback: 'Chapter {n}',
    sectionFallback: 'Section {n}',
    untitledBook: 'Untitled EPUB Book',
    emptyChapter: 'Empty Chapter',
    noChaptersHtml: 'This book has no displayable chapters',
  },

  seed: {
    book1Title: 'Deep Reading Methodology: From Highlights to Structured Creation',
    book1Author: 'ReadingSpace Study Guide',
    book1NotePath: 'Library/Books/Deep Reading Methodology - From Highlights to Structured Creation.md',
    book1Summary:
      'Explores why most bookmark folders become digital graveyards, and how card annotations, mind-map synthesis, and agent inquiry turn reading into lasting mastery.',
    book1Tag1: 'Reading Method',
    book1Tag2: 'Card Notes',
    book1Tag3: 'Deep Learning',
    book1Body: `# Deep Reading Methodology: From Highlights to Structured Creation

## Chapter 1: Why Highlighting Is Not Understanding

Many readers highlight densely across long articles and books, yet rarely restate the author's reasoning in their own words after closing the page. Passive highlighting merely creates the cognitive illusion of mastery.

True deep reading requires three transitions:
1. **Capture**: Pinpoint sentences that spark thought, distinguishing core theses (highlight), key evidence (underline), and open questions (wavy underline).
2. **Dialogue**: Interrogate the text — under what boundary conditions does this claim hold, and where would it break down?
3. **Synthesize**: Mount scattered excerpt cards onto your own question tree and mind map so ideas from different authors confront one another on a single canvas.

## Chapter 2: Writing Is Not the Output of Thinking, It Is the Medium

Only when you place seemingly isolated reading cards onto the Staging Board and assemble a coherent argument does your mind begin to uncover and fill logical gaps. The best role of an Agent is not to read the book for you, but to surface a counterexample you read three months ago when your thinking stalls.

## Chapter 3: Multisensory Review and Spaced Wandering

Visual reading excels at dense derivations, while Audio Review fits walks and commutes for revisiting curated highlights. Through periodic card wandering, older knowledge collides with today's questions to spark new insight.
`,
    book2Title: 'Living Knowledge Space: Connecting a Personal Library to a Native Agent Harness',
    book2Author: 'AI Systems Monograph',
    book2NotePath: 'Library/Articles/Living Knowledge Space - Connecting a Personal Library to a Native Agent Harness.md',
    book2Summary:
      'Explains how a composable plugin harness lets readers, highlight card boxes, mind maps, and multi-step reasoning agents share one living context graph.',
    book2Tag1: 'Agent',
    book2Tag2: 'Knowledge Graph',
    book2Tag3: 'Cognitive Tools',
    book2Body: `# Living Knowledge Space: Connecting a Personal Library to a Native Agent Harness

## From Static Archive to Living External Memory

Traditional reading apps lock notes inside static pages. Inside a native Agent Harness, every book, highlight card, and mind map becomes a first-class object that models can search, cite, and write back to in real time.

## Core Collaboration Patterns

- **On-Demand Inline Citations**: Pick a highlight card or mind map in chat via \`@\` to keep context focused and noise-free.
- **Staging Board Buffer**: Collect key arguments across multiple sources, reorder them, and dispatch a structured prompt while keeping agency in the reader's hands.
- **Structured Writeback**: Save distilled insights and mind maps back into your library and card box in one click, compounding knowledge over time.
`,
    hl1CardTitle: 'The Cognitive Illusion of Passive Highlighting',
    hl1Content:
      'Passive highlighting merely creates the cognitive illusion of mastery. True deep reading requires three transitions: capture, dialogue, and synthesis.',
    hl1Tag1: 'Reading Method',
    hl1Tag2: 'Core Thesis',
    hl1Comment: 'After every highlight, force yourself to write one line on what real problem this idea explains.',

    hl2CardTitle: 'Writing as the Medium of Thinking',
    hl2Content:
      'Only when you place seemingly isolated reading cards onto the Staging Board and assemble a coherent argument does your mind begin to uncover and fill logical gaps.',
    hl2Tag1: 'Card Writing',
    hl2Tag2: 'Internalization',
    hl2Comment: 'That is the exact purpose of the Staging Board: gather and arrange first, then debate and refine.',

    hl3CardTitle: 'The Ideal Role of an AI Reading Companion',
    hl3Content:
      'The best role of an Agent is not to read the book for you, but to surface a counterexample you read three months ago when your thinking stalls.',
    hl3Tag1: 'AI Companion',
    hl3Tag2: 'Critical Thinking',
    hl3Comment: 'Avoid replacing real reading with three-sentence summaries; use AI for cross-book Socratic questioning.',

    hl4CardTitle: 'Living External Memory & Knowledge Compounding',
    hl4Content:
      'Every book, highlight card, and mind map becomes a first-class object that models can search, cite, and write back to in real time.',
    hl4Tag1: 'Agent',
    hl4Tag2: 'Compounding',
    hl4Comment: 'Complete loop: reading input -> structured cards -> chat co-creation -> writeback to library.',

    mindTitle: 'ReadingSpace Deep Reading Loop',
    mindDescription:
      'Connects library reading, highlight card annotations, Staging Board thinking, and mind-map visualization on one knowledge canvas',
    mindRootText: 'Deep Reading & Creation Loop',
    mindNodeCapture: '1. Archive & Read: Precision Capture',
    mindNodeCapture1: 'Highlight: Core theses & conclusions',
    mindNodeCapture2: 'Underline / Wavy: Key evidence & open questions',
    mindNodeThink: '2. Think & Lookup: Inquiry & Staging',
    mindNodeThink1: 'Multi-card arrangement on Staging Board',
    mindNodeOutput: '3. Note & Write: Compounding Knowledge',

    qn1Title: 'Reading Spark: Reserve wavy underline for claims I disagree with',
    qn1Content:
      'Highlighting everything in yellow makes it impossible during review to tell what I agreed with versus doubted. New convention: yellow highlight = core insight, green underline = evidence/case, purple wavy = blind spot to challenge.',
    qn1Tag1: 'Annotation System',
    qn1Tag2: 'Spark',

    qn2Title: 'Organize Chapter 2 cards of Deep Reading Methodology and run AI counterarguments',
    qn2Content:
      'Drag the 2 cards from Chapter 2 into the Staging Board and write an 800-word review grounded in my own reading workflow.',
    qn2Tag1: 'Reading Plan',
    qn2Tag2: 'Todo',

    syn1Title: 'Excerpt: Writing as the Medium of Thinking',
    syn1Content:
      '"Only when you place seemingly isolated reading cards onto the Staging Board and assemble a coherent argument does your mind begin to uncover and fill logical gaps."',
    syn1SourceTitle: 'Deep Reading Methodology',
    syn1Tag1: 'Card Writing',

    syn2Title: 'My Follow-up Prompt Draft',
    syn2Content:
      'Using the excerpt above, design a sustainable 20-minute daily "Read -> Card -> Output" minimal checklist I can stick with.',
    syn2Tag1: 'Question',
  },

  config: {
    quickTemplates: {
      quickExplainLabel: 'Quick Explain',
      quickExplainShort: 'Explain',
      quickExplainPrompt: `You are a concise, rigorous writing and reading assistant. Provide a crisp "10-second quick explanation" of the [Selected Text] with high information density and zero filler.

Rules:
1) Decide whether [Selected Text] is a term/concept or a sentence/claim: define terminology clearly, or unpack the core thesis and reasoning for sentences.
2) Strictly follow this 4-bullet Markdown list (write "None" if not applicable):
- **Summary**: <one crisp sentence under 25 words>
- **Explanation**: <2-3 sentences explaining its direct meaning and role in context>
- **Key Points**: <2-3 key steps or hidden assumptions>
- **Example**: <1 concrete analogy or example fitting the context>

[Source] {bookTitle} ({location})
[Selected Text]
{selectedText}

[Nearby Context]
{context}`,

      quickTranslateLabel: 'Quick Translate',
      quickTranslateShort: 'Translate',
      quickTranslatePrompt: `You are an expert academic and editorial translator. Translate [Selected Text] accurately:
1) Translate non-English text into natural, idiomatic English; if the source is already English, provide a clear plain-English paraphrase or concise definition.
2) For a single word, compound, or short phrase: output phonetic transcription + 1-3 context-appropriate meanings ordered by relevance.
3) If PDF/EPUB extraction introduced line-break hyphens or merged words (e.g. Massmarket), restore them (mass market) before translating.
4) Output the translation directly with no preamble or repetition of the original text.

[Nearby Context] {context}
[Selected Text]
{selectedText}`,

      wordDetailLabel: 'Word Detail',
      wordDetailShort: 'Dict',
      wordDetailPrompt: `Act as an in-depth dictionary assistant and analyze the word/phrase "{selectedText}" in context:
- **Core Meanings**: Include part of speech and group definitions by frequency (highlight the sense used in this sentence)
- **Etymology & Roots**: Briefly explain roots, affixes, or origin in under 40 words
- **Common Collocations**: List 3-4 typical collocations with short glosses
- **Synonyms & Nuance**: List 2-3 close synonyms and point out subtle differences in one sentence each

[Context Sentence] {context}`,

      syntaxTreeLabel: 'Syntax Tree',
      syntaxTreeShort: 'Syntax',
      syntaxTreePrompt: `Break down the grammatical structure of the complex sentence below and render its main clause and modifier hierarchy as a vertically aligned ASCII tree:
1) Provide a clean, plain-language restatement first.
2) Output an ASCII syntax tree in a code block (using ├─, └─, │ to label Subject / Verb / Object / Relative Clause / Adverbial / Parenthetical and modifier links).
3) Extract 1-2 reusable sentence patterns or idiomatic structures.

[Target Sentence]
{selectedText}`,

      knowledgeLinkLabel: 'Library Links',
      knowledgeLinkShort: 'Link',
      knowledgeLinkPrompt: `First call rs_search_knowledge to search my ReadingSpace library for related historical highlight cards, flash notes, or mind-map nodes (and call rs_read_document if needed for context in "{bookTitle}"), then provide:
1) **Cross-Book Connections**: Which prior notes corroborate, extend, or contradict this passage?
2) **Further Inquiry**: Propose 1-2 deep questions worth exploring or adding to a mind map.

[Current Source] "{bookTitle}" ({location})
[Selected Passage]
{selectedText}
[Context]
{context}`,

      cardExplainLabel: 'Card Explain',
      cardExplainShort: 'Explain',
      cardExplainPrompt: `You are a deep-reading annotation mentor. Provide a concise, insightful commentary on the highlighted quote below (to save directly as an AI annotation on the card):
- **Core Thesis**: Distill the central claim or implicit assumption in one sentence
- **Deep Commentary**: Add mechanism, boundary counterexamples, or practical takeaway grounded in the book (2-3 crisp sentences)

[Source Document] "{bookTitle}" ({location})
[Highlighted Quote]
{selectedText}`,
    },

    aiPrompts: {
      mindMapAutoGenPrompt: `Based on the content of "{bookTitle}"{scopeLabel} below, generate a comprehensive, clearly structured English mind map faithful to the original logical flow.

Rules:
1) Follow the chapter/section sequence with 5 to 9 primary branches, each containing 2 to 5 child nodes (plus a 3rd level where helpful).
2) Keep each node's text crisp (under 10 words) and note dense with a key takeaway or evidence (under 25 words).
3) Output ONLY a valid JSON object with no extra commentary.

[Source Text]:
{sourceText}`,
      reviewQuizPrompt:
        'Ask me 2 Socratic reflection questions about this highlight card to test whether I have truly internalized it.',
      mindMapCollabPrompt:
        'Review this knowledge mind map, point out logical blind spots, or suggest branches to expand with rs_upsert_mindmap.',
      quoteFollowUpPrefix: 'Follow-up: ',
    },
  },

  tts: {
    voices: {
      xiaoxiao: 'Xiaoxiao · Warm Natural Female ZH (Recommended)',
      yunxi: 'Yunxi · Clear Calm Male ZH',
      xiaoyi: 'Xiaoyi · Bright Articulated Female ZH',
      yunjian: 'Yunjian · Deep Narrative Male ZH',
      xiaobei: 'Xiaobei · Friendly Natural Female ZH',
      jenny: 'Jenny · Natural US Female EN',
      libby: 'Libby · Crisp UK Female EN',
      guy: 'Guy · Calm US Male EN',
      nanami: 'Nanami · Natural Japanese Female JA',
      keita: 'Keita · Calm Japanese Male JA',
    },
    cloudPresets: {
      azureLabel: 'Microsoft Azure Neural Speech (Official Edge Voices)',
      azureHint:
        'Official Microsoft neural voices matching Edge (Azure Speech includes 500k free characters/month). Replace "eastasia" with your resource region and enter your Speech Key.',
      azureXiaoxiao: 'Xiaoxiao · Warm Natural Female ZH (Edge)',
      azureYunxi: 'Yunxi · Clear Calm Male ZH (Edge)',
      azureXiaoyi: 'Xiaoyi · Bright Female ZH',
      azureYunjian: 'Yunjian · Deep Broadcast Male ZH',
      azureJenny: 'Jenny · Natural US Female EN',
      azureLibby: 'Libby · Crisp UK Female EN',
      azureNanami: 'Nanami · Natural Japanese Female JA',
      azureKeita: 'Keita · Calm Japanese Male JA',

      openaiLabel: 'OpenAI-Compatible API (/v1/audio/speech)',
      openaiHint: 'Works with OpenAI and any AI gateway or local TTS server implementing /v1/audio/speech.',
      openaiNova: 'Nova · Bright Natural Female',
      openaiAlloy: 'Alloy · Balanced Neutral',
      openaiShimmer: 'Shimmer · Warm Soft Female',
      openaiEcho: 'Echo · Calm Male',
      openaiOnyx: 'Onyx · Deep Broadcast Male',

      dashscopeLabel: 'Alibaba Cloud DashScope Qwen-TTS / CosyVoice',
      dashscopeHint: 'Enter your DashScope API Key (sk-...) for qwen-tts / qwen3-tts-flash models.',
      dashscopeCherry: 'Cherry · Warm Bilingual ZH/EN',
      dashscopeSerena: 'Serena · Gentle Articulate Female',
      dashscopeEthan: 'Ethan · Fresh Clear Male',
      dashscopeChelsie: 'Chelsie · Expressive Narrative Female',

      siliconflowLabel: 'SiliconFlow (CosyVoice2)',
      siliconflowHint: 'Enter your SiliconFlow API Key to stream audio via /v1/audio/speech.',
      siliconflowAnna: 'Anna · Calm Natural Female',
      siliconflowBella: 'Bella · Soft Expressive Female',
      siliconflowAlex: 'Alex · Clear Resonant Male',
      siliconflowClaire: 'Claire · Smooth Articulate Female',

      customLabel: 'Custom / Local HTTP TTS Gateway',
      customHint:
        'Connect to a local TTS server (e.g. http://127.0.0.1:...) or any endpoint returning audio bytes or JSON audio_url.',
    },
    errors: {
      invalidEndpoint: 'Please enter a valid speech API URL in Settings (or click a preset to fill it in).',
      missingAzureKey: 'Please enter your Microsoft Azure Speech Key (Ocp-Apim-Subscription-Key) in Settings.',
      azureHttpError: 'Azure Speech API returned HTTP {status}{detail}',
      apiHttpError: 'AI Speech API returned HTTP {status}{detail}',
      missingAudioInJson: 'Speech API JSON response did not contain an audio stream or audio URL',
      emptyText: 'Speech text is empty',
      useEdgeOrCloud:
        'Use the local Microsoft Edge speech service or native browser speech for Edge TTS, or switch to a Cloud Speech API.',
    },
  },

  webExtractor: {
    enterUrlOrShareText: 'Please enter a web URL or share text containing a URL',
    invalidHttpUrl: 'No valid http:// or https:// URL found',
    onlyHttpSupported: 'Only http:// and https:// URLs are supported',
    wechatVerificationBlocked:
      'This WeChat article triggered an anti-bot verification page. Open it in your browser, copy the full article text, and use "Paste Clipboard Text" to import.',
    wechatDefaultTitle: 'WeChat Official Account Article',
    wechatDefaultAuthor: 'WeChat Official Account',
    platformWechat: 'WeChat',
    tagWechatOfficial: 'WeChat Article',
    xhsVerificationBlocked:
      'This Xiaohongshu link requires sign-in or security verification. Open the note in your browser, copy its text, and use "Paste Clipboard Text" to import.',
    xhsImagesHeading: '### Note Images',
    xhsImageAlt: 'Image {n}',
    xhsDefaultTitle: 'Xiaohongshu Note',
    xhsDefaultAuthor: 'Xiaohongshu Author',
    platformXiaohongshu: 'Xiaohongshu',
    platformWeb: 'Web Clip',
    fetchFailedHttp: 'Failed to fetch web page (HTTP {status})',
  },

  dictionary: {
    meaningJoiner: '; ',
    inflectionsLabel: '**Inflections**: {items}',
    phrasesHeading: '**Common Phrases**:',
    examplesHeading: '**Bilingual Examples**:',
    ukIpa: 'UK /{ipa}/',
    usIpa: 'US /{ipa}/',
    ukAudio: 'UK',
    usAudio: 'US',
    audioN: 'Audio {n}',
    youdaoName: 'Youdao Dictionary',
    bingName: 'Bing Dictionary',
    fallbackPos: 'Meaning',
    enterTermError: 'Please enter a word or phrase to look up',
    notFoundMarkdown:
      '{sourceName} has no entry for "{query}". Try another dictionary source or use AI Dictionary for contextual analysis.',
    notFoundError: '{sourceName} found no standard entry for "{query}"',
    timeoutError: '{sourceName} request timed out. Retry later or switch dictionary source.',
    networkError: '{sourceName} connection failed ({detail}). Try another dictionary or AI Dictionary.',
  },

  chatActions: {
    panelsDisabled: 'In-reply ReadingSpace action panels are turned off',
    invalidActionId: 'Invalid ReadingSpace action ID',
    actionUnavailable: 'This action record is no longer available. Please start it again in chat.',
    actionOtherLibrary:
      'This action belongs to a different ReadingSpace library. Switch back to that library or start a new action.',
    invalidMenuRequest: 'Invalid ReadingSpace action menu request',
    sessionUnavailable: 'Current DSH session cannot be read. Please reopen the conversation.',
    menuUnavailable: 'The action menu for this reply is no longer available. Please open it again.',
    switchStandaloneForAttachment: 'Switch back to the standalone ReadingSpace library to import chat attachments.',
    noMatchingExcerpts: 'No matching excerpts found. Try another keyword or save a highlight first.',
    excerptDefaultSource: 'ReadingSpace Excerpt',
    pageNumber: 'Page {page}',
    archiveNotFound: 'Specified document not found. Check the title before creating a reading reminder.',
    noLinkableArchives: 'No linkable documents found. Specify a title or import a document into ReadingSpace first.',
    unsupportedActionKind: 'Only PDF import, excerpt collection, and reading reminders are currently supported.',
    kindMismatch: 'Submission does not match this ReadingSpace action',
    selectPdfAndTitle: 'Please select a PDF file and enter a title',
    pdfTooLarge: 'Chat import supports PDFs up to 128 MiB. Import larger files from the Library space.',
    pdfEmptyOrInvalidSize: 'PDF file is empty or has an invalid size',
    pdfSizeMismatch: 'PDF file size does not match the uploaded attachment',
    selectValidPdf: 'Please select a valid PDF file',
    tagChatImport: 'Chat Import',
    selectExcerptsInReply: 'Please select at least one excerpt from this reply',
    someExcerptsDeleted: 'Some selected excerpts were deleted. Please search again before saving.',
    switchStandaloneForMindMap: 'Switch back to the standalone ReadingSpace library to generate a mind map.',
    singleBookExcerptsTitle: '{sourceTitle} · Excerpts',
    defaultExcerptsMindMapTitle: 'Excerpts Mind Map',
    defaultExcerptSection: 'Excerpts',
    defaultDocumentNode: 'Document',
    selectReminderFields: 'Please choose a document, enter reminder text, and pick a valid future time',
  },

  query: {
    defaultStepGenerateMindMap: 'Generate Mind Map',
    jsonEmptyInput: '{step} failed: input is empty (existing mind map was not modified)',
    jsonNotFound: '{step} failed: no valid mind-map JSON object found; existing mind map is safe — please retry',
    jsonParseFailed:
      'Mind-map JSON parsing failed during {step} ({detail}). Existing mind map was not modified; retry or switch to a more reliable model.',
    noModelSelected:
      'No active DSH model detected. Select a default model below the DeepSeek Harness chat box or in Settings first.',
    llmServiceUnavailable: 'DSH llm service is not attached in the current host environment',
    currentDocumentFallback: 'Current Document',
    currentSelectionFallback: 'Current Selection',
    searchingKnowledge: 'Searching ReadingSpace library for cards and mind maps related to "{snippet}"...',
    evidenceCardLine: '- [Card "{source}"]: "{quote}"{comment}',
    evidenceCardComment: ' (Note: {comment})',
    evidenceMindMapLine: '- [Mind Map "{docTitle}" node]: {nodeText}',
    evidenceQuickNoteLine: '- [Spark Note "{title}"]: {content}',
    searchKnowledgeDone: 'Searched library: {highlights} cards, {mindMaps} mind-map nodes matched',
    readingDocContext: 'Reading structure and annotation context of "{bookTitle}"...',
    evidenceBookHighlightsLine: '- [Existing annotations in this book ({count})]: {items}',
    evidenceBookHighlightQuote: '"{quote}"',
    evidenceJoiner: '; ',
    readingDocContextDone: 'Linked {count} annotation(s) from this book as context',
    agentEvidenceHeader: '\n\n[Personal Library Evidence Retrieved by DSH Agent]\n{lines}',
    agentEvidenceEmpty:
      '\n\n[DSH Agent Search Result] No direct keyword match found in existing cards; provide insights grounded in the current passage and cross-disciplinary links.',
    fallbackPromptTemplate: 'Concisely explain the following passage in context:\n{selectedText}\n\nContext: {context}',
    noSelectedText: '(No text selected)',
    noExtraContext: 'No additional context',
    followUpOriginal: '[Original Selection] (from "{bookTitle}" · {location}):\n{selectedText}',
    followUpPrevious: '[Previous Answer]:\n{answer}',
    followUpQuestion: '[Follow-up Question (answer directly and concisely)]:\n{question}',
    systemPromptAgent:
      'You are the built-in ReadingSpace Deep Reading Companion Agent in DeepSeek Harness. Use the retrieved personal library cards and document context to give a clear, insightful Markdown answer.',
    systemPromptFast:
      'You are the built-in ReadingSpace Fast Reading Query Assistant in DeepSeek Harness. Follow the user prompt template strictly and output crisp Markdown with no filler.',
    noSourceTextForMindMap: 'No body text or excerpt content available in the selected scope',
    scopeWrap: ' ({scope})',
    granularityDetailed:
      '\n[Granularity]: Detailed evidence mode — include 6 to 9 primary branches, each with 3 to 6 child nodes and third-level supporting details where helpful.',
    granularityConcise:
      '\n[Granularity]: Concise outline mode — distill 4 to 6 core chapters/theses, with 2 to 3 key points per branch.',
    sourceTextAppendix: '\n\n[Source Text]:\n{sourceText}',
    defaultMindMapUserPrompt:
      'Based on the content of "{title}"{scope} below, generate a comprehensive, clearly structured mind map faithful to the original logic.\n\n[Source Text]:\n{sourceText}',
    jsonSchemaAppendix: `\n\n[Strict Output Protocol (Required)]
Output ONLY raw JSON parseable by JSON.parse with NO Markdown code fences:
{
  "title": "Central Mind Map Title",
  "nodes": [
    {
      "text": "Primary Branch Title",
      "note": "Concise thesis or key evidence",
      "children": [
        { "text": "Sub-concept / Evidence", "note": "Brief detail", "children": [] }
      ]
    }
  ]
}`,
    mindMapSystemPrompt:
      'You are an expert knowledge structurer and mind-map architect. Output strictly valid JSON objects only.',
    autoGenerateStepLabel: 'Auto-generate Mind Map',
    emptyMindMapNodes: 'Mind-map node list is empty',
    defaultNodeText: 'Key Point',
    autoGeneratedDescription: 'Auto-synthesized by DSH from "{title}"{scope}',
  },

  tools: {
    visualReplyDisabled: 'Visual Replies are turned off in DSH Chat Integration',
    chatToolDisabled: 'This ReadingSpace chat tool is turned off in DSH Chat Integration',
    requireDshSession: 'Please run ReadingSpace actions inside a DSH chat session',
    preparePdfWithFiles:
      'The panel lists {count} PDF attachment(s). Ask the user to verify the title and tags, then click Import.',
    preparePdfPicker:
      'Ask the user to click "Choose PDF File" in the panel, confirm title and tags, and click Import.',
    prepareCollectExcerpts:
      'The panel offers {count} selectable excerpt(s) with quotes and sources. Guide the user to select them in the panel without repeating every quote in prose.',
    prepareReminderSelect: 'choose a document',
    prepareReminderVerify: 'confirm the selected document',
    prepareReminder:
      'The panel lists {count} linkable document(s). Ask the user to {action} and reminder time, then save.',
    preparePanelFooter: 'A ReadingSpace action panel will appear at the end of this reply. {instruction}',

    helpHeader: 'ReadingSpace v{version} · [User Guide](<{guide}>)',
    helpTopics: 'Guide topics: {topics}',
    helpTopicsJoiner: ', ',
    helpOriginalImage: '[{caption} (Original)](<{url}>)',

    overviewArchives: '- Library items: {total} (Reading: {reading}, Finished: {finished})',
    overviewHighlights: '- Highlight cards: {highlights} | Sparks & Todos: {quickNotes} (Pending: {pendingTodos})',
    overviewDueFlashcards: '{count} flashcard(s) due for review',
    overviewMindMaps: '- Mind maps: {mindMaps} | Active reading days: {streakDays}',

    libraryEmpty: 'No matching items found in the ReadingSpace library.',
    libraryItemLine: '[{index}] id={id} | "{title}" ({status}, {progress}%) — path="{notePath}"',

    importUrlResult: 'Imported web article into Library: "{title}" ({notePath})',

    readDocHeader: '# {title} ({notePath})\nLinked highlight cards: {count}\n\n{content}',
    readDocEpubToc: 'EPUB {count} chapters: {chapters}\n\n',
    readDocPdfPages:
      'PDF {total} pages (currently reading pages {start}-{end}; pass pageStart / pageEnd to continue)\n\n',
    readDocScannedPdfFallback: '(Scanned or textless PDF document; loaded linked highlights and notes as context)',

    searchHeader: 'ReadingSpace Global Search "{query}" matched {total} item(s):',
    searchSectionArchives: '\n[Books & Articles]\n{lines}',
    searchArchiveLine: '- ({id}) "{title}": {summary}',
    searchSectionHighlights: '\n[Highlight Cards]\n{lines}',
    searchHighlightLine: '- ({id}) [{style}/{color}] {label}: "{content}"',
    searchSectionQuickNotes: '\n[Sparks & Todos]\n{lines}',
    searchQuickNoteLine: '- [{kind}] {title}: {content}',
    searchSectionMindMaps: '\n[Mind Map Nodes]\n{lines}',
    searchMindMapLine: '- "{docTitle}" -> {nodeText}',

    saveCommentSummary: 'Saved AI annotation to card "{label}"',
    saveHighlightDefaultTag: 'AI Digest',
    saveHighlightSummary: 'Created new highlight card "{label}"',
    saveDocDefaultTitle: 'AI Deep Reading Synthesis',
    saveDocDefaultTag: 'Reading Report',
    saveDocSummary: 'Archived synthesis report "{title}" to Library ({notePath})',
    saveQuickNoteDefaultTitle: 'AI Reading Spark',
    saveQuickNoteDefaultTag: 'AI Insight',
    saveQuickNoteTodoLabel: 'reading todo',
    saveQuickNoteIdeaLabel: 'reading spark',
    saveQuickNoteSummary: 'Saved {kindLabel} to {notePath}',

    upsertMindMapRender:
      'Saved mind map "{title}" (id={id}) to ReadingSpace Mind Map space:\n\n```mermaid\n{mermaid}\n```',
    upsertMindMapStep: 'Tool rs_upsert_mindmap rootJson parsing',
    upsertMindMapInvalidRoot:
      'Invalid rootJson: must be a root node object with string `text` and array `children` (existing mind map untouched)',

    showWidgetRender:
      'Rendered visual reply chart "{title}" (id={id}, render_mode={renderMode}). No need to repeat the chart source in text.',

    proposeMindMapRender:
      'Rendered Three-Mode Mind Map Writeback Authorization Card "{title}" ({count} main branches) below this reply so the user can append to a node, replace with 1-click Undo, or save as a new map.',
    proposeMindMapStep: 'Tool rs_propose_mindmap rootJson parsing',
    proposeMindMapInvalidRoot: 'Invalid rootJson: must be a root node object with string `text` and array `children`',

    orgBundleTitleWithArchive: '# ReadingSpace Note Organizer Bundle · "{title}" (archiveId={id})',
    orgBundleTitleSelected: '# ReadingSpace Note Organizer Bundle (Selected Cards)',
    orgBundleModeLine: '- Mode: {modeTitle} (`{modeId}`) | Default visual layout: `{layout}`',
    orgBundleSaveLine: '- Save policy: `{saveBehavior}` | Default targets: {targets}',
    orgBundleStatsLine:
      '- Stats: {total} cards (Doodles/Snapshots: {doodles} · Comments: {comments} · Suspected noise: {noise} · Needs right-page completion: {needsRight} · OCR extracted: {ocr} · Unparsed images: {unparsed})',
    orgBundleChannelLine: '- Vision channel: `{channel}` | Local env: {platform} — {ocrMessage}',
    orgBundleNoiseHeading: '\n## Suspected Noise Candidates (Confirm with user before deleting)',
    orgBundleDoodlesHeading: '\n## Doodle / Page Snapshot Images (Vision models can read absImagePath directly)',
    orgBundleDoodleOcrSnippet: '\n  - OCR pre-extract: {text}',
    orgBundleDoodleLine:
      '- `{id}`{chapter} | Anchor: {anchor} | Needs right page: {needsRight} | absImagePath: {path} | ocrStatus: {ocrStatus}{ocrSnippet}',
    orgBundleYes: 'Yes',
    orgBundleNo: 'No',
    orgBundleMissing: 'Missing',
    orgBundleHighlightsHeading: '\n## Full Highlights & Annotations (Book Chapter Order)',
    orgBundleChapterWrap: '[{chapter}]',
    orgBundleDoodleBadge: '[Doodle]',
    orgBundleQuoteLine: '\n   Quote: {content}',
    orgBundleCommentLine: '\n   Notes: {comments}',
    orgBundleOcrLine: '\n   OCR: {ocr}',

    orgProposeReady: 'Ready',
    orgProposeNone: 'None',
    orgProposeRender:
      'Rendered "AI Note Organizer · Preview & Save" confirmation card "{title}" (Visual Board: {visualState} · Organized Doc: {docState} · Noise candidates: {cleanCount} · Card enrichments: {enrichCount} · Action todos: {todoCount}). Guide the user to review and confirm in the card.',
    orgProposeNoiseDefaultReason: 'Suspected noise entry',
    orgProposeTitleWithArchive: 'AI Organized Notes · "{title}"',
    orgProposeTitleDefault: 'AI Organized Notes',
    orgProposeVisualTitleWithArchive: 'Visual Board · "{title}"',
    orgProposeMindMapTitleWithArchive: 'Organized Mind Map · "{title}"',
    orgProposeTagDefault: 'AI Organized',

    orgApplyHeading: 'Saved AI note organization outputs:',
    orgApplyVisualLine: '- Visual Board: "{title}" (id={id}, bookmarked in Visual Canvas)',
    orgApplyDocAttachedLine:
      '- Organized Doc: "{title}" (attached under book at {path}; open from the book card to read)',
    orgApplyDocStandaloneLine: '- Organized Doc: "{title}" (archiveId={id})',
    orgApplyCleanedLine: '- Removed confirmed noise cards: {count}',
    orgApplyEnrichedLine: '- Enriched cards with comments/tags: {count}',
    orgApplyTodosLine: '- Created reading todos: {count}',
    orgApplyMindMapLine: '- Synced mind map: "{title}" (id={id})',
    orgApplySkippedLine: '- Note: {reason}',
    orgApplyDefaultVisualTitle: 'AI Visual Note Board',
    orgApplyDefaultMindMapTitle: 'AI Organized Mind Map',

    orgConfigProposeRender:
      'Rendered "AI Note Organizer Config Preview & Apply Card": {summary}{diffsSection}\nGuide the user to click "Apply Immediately" on the card (or confirm in chat).',
    orgConfigProposeDiffsSection: '\nProposed changes:\n{lines}',
    orgConfigProposeDefaultTitle: 'AI Note Organizer Config Proposal',
    orgConfigUpdateRender:
      'Saved ReadingSpace AI Note Organizer configuration and hot-reloaded immediately (no DSH restart needed):\n{lines}',
  },

  bridge: {
    statusDisabledDefault: 'Off (standalone by default; external port not listening)',
    statusDisabledStandalone: 'Off (standalone library mode)',
    statusListening: 'External bridge listening on 127.0.0.1:{port}',
    statusPortOccupied: 'Port {port} is already occupied by another local service',

    didaSyncFailedHttp: 'Failed to sync todo (HTTP {status}){detail}',
    edgeCompanionNotInitialized: 'Edge TTS speech service is not initialized in the current host environment',
    titleAndContentRequired: 'Title and content are required',
    fileNameAndBinaryRequired: 'File name and binary data are required',
    validUrlRequired: 'Please enter a valid web URL',
    obsidianDeleteArchiveForbidden:
      'Currently in external Obsidian mount mode; deleting original vault documents is disabled.',
    archiveIdRequired: 'archiveId is required',
    obsidianBatchDeleteArchiveForbidden:
      'Currently in external Obsidian mount mode; batch-deleting original vault documents is disabled.',
    obsidianBatchUpdateStatusForbidden:
      'Currently in external Obsidian mount mode; batch-updating original vault document status is disabled.',
    switchStandaloneForTags: 'Switch back to the standalone DSH library to edit document tags.',
    lookupMarkFieldsRequired: 'filePath, term, and brief are required',
    obsidianEnrollFlashcardForbidden:
      'External Obsidian mount read-only guard active; switch back to standalone DSH library to add flashcards.',
    highlightIdRequired: 'highlightId is required',
    invalidFocusSeconds: 'Invalid focus duration',
    obsidianDeletePomodoroForbidden:
      'External Obsidian vault guard: deleting focus records in the source vault is disabled.',
    obsidianClearPomodoroForbidden:
      'External Obsidian vault guard: clearing focus records in the source vault is disabled.',
    obsidianDeleteHighlightForbidden:
      'External Obsidian mount mode active; deleting source Obsidian ReadingSpace cards is disabled.',
    obsidianBatchUpdateHighlightForbidden:
      'External Obsidian mount read-only guard: batch-editing source vault cards is disabled.',
    obsidianBatchDeleteHighlightForbidden:
      'External Obsidian mount mode active: batch-deleting source vault cards is disabled.',
    highlightContentRequired: 'Highlight content cannot be empty',
    obsidianUpdateImagesForbidden:
      'External Obsidian mount read-only guard: editing card images in the source vault is disabled.',
    targetCardNotFound: 'Target card not found',
    obsidianUpdateCommentForbidden:
      'External Obsidian mount read-only guard: editing comments in the source vault is disabled.',
    obsidianDeleteCommentForbidden:
      'External Obsidian mount read-only guard: deleting comments in the source vault is disabled.',
    obsidianClearActivityForbidden:
      'External Obsidian vault guard: resetting reading activity in the source vault is disabled.',
    obsidianImportWeReadForbidden:
      'Currently in external Obsidian mount mode; switch back to standalone DSH library to import WeRead notes.',
    wereadMissingUid: 'Missing WeRead QR session uid',
    wereadCookieRequired: 'Please paste your WeRead web login Cookie',
    switchStandaloneGeneral: 'Please switch back to the standalone DSH library first',
    switchStandaloneWeReadSync: 'Please switch back to the standalone DSH library before syncing WeRead',
    wereadModeRequired: 'Please choose a WeRead sync mode',
    wereadConfirmFullOverwrite: 'Please confirm the full-sync overwrite scope',
    wereadSelectBooks: 'Please select at least one WeRead book to sync',
    switchStandaloneWeReadRemoteDeletes:
      'Please switch back to the standalone DSH library before handling remote-deleted cards',
    switchStandaloneWeReadImport: 'Please switch back to the standalone DSH library before importing WeRead books',

    dshModelUnavailable:
      'No available DSH model service detected. Confirm a default model is selected in the chat bar.',
    translateParagraphsSystem:
      'You are an editorial bilingual translator. For each paragraph prefixed with [[N]]: translate non-English text into natural, idiomatic English (or if the source is English, into clear, natural Chinese). Strictly preserve every [[N]] prefix in 1-to-1 order with no omissions or commentary.',
    translateParagraphsUser:
      'Translate the following {count} paragraphs one by one, keeping every [[N]] prefix intact:\n\n{source}',

    contentRequired: 'Content cannot be empty',
    obsidianDeleteQuickNoteForbidden:
      'Currently in external Obsidian mount mode; deleting source vault notes is disabled.',
    untitledMindMap: 'Untitled Mind Map',
    queryEngineNotInitialized: 'DSH query engine is not initialized yet',
    defaultMindMapTitle: 'Knowledge Mind Map',
    noHighlightsForMindMap:
      'This document has no highlight cards yet. Add highlights or switch scope to full text / selected chapters.',
    mindMapSourceChapterWrap: '[{chapter}] ',
    mindMapSourceCommentLine: '\n  Notes: {comments}',
    mindMapSourceCommentJoiner: '; ',
    mindMapScopeHighlights: 'Selected Highlights ({count})',
    mindMapScopeChapters: 'Selected {count} Chapters',
    obsidianDeleteMindMapForbidden:
      'Currently in external Obsidian mount mode; deleting source vault mind maps is disabled.',
    mindMapIdRequired: 'mindMapId is required',
    obsidianBatchDeleteMindMapForbidden:
      'Currently in external Obsidian mount mode; batch-deleting source vault mind maps is disabled.',
    chartTitleAndCodeRequired: 'Chart title and content cannot be empty',
    chartIdRequired: 'chartId is required',
    tagVisualReply: 'Visual Reply',

    noticeBackupRestored: 'Backup restored · {archives} items · {highlights} highlights',
    noticeWeReadInterrupted: 'WeRead sync was interrupted; already-imported books remain available',
    noticeWeReadPaused: 'WeRead sync is paused',
    noticeDueFlashcards: '{count} vocabulary / term flashcard(s) due today',

    obsidianImportBackupForbidden:
      'Currently in external Obsidian mount mode; switch back to standalone DSH library before restoring a backup.',
    backupPayloadRequired: 'Please provide a valid JSON snapshot or full ZIP backup package',

    didaTokenRequired: 'Please enter your official Dida365 / TickTick OpenAPI Access Token first',
    didaConnectFailedHttp: 'Failed to connect to Dida365 / TickTick API (HTTP {status}){detail}',
    didaConfigRequired: 'Please enable and configure Dida365 / TickTick Access Token in Settings -> Connectors first',
    targetTodoNotFound: 'Target todo not found',
    didaNoTaskId: 'Remote Dida365 / TickTick API did not return a task ID',
    obsidianPathRequired: 'Please select or enter the Obsidian vault path to sync',
    obsidianSamePathGuard:
      'Safety guard blocked: standalone library path matches the selected Obsidian vault path; cleanup aborted to protect source data.',

    visualWidgetDefaultTitle: 'Visual Reply',
    visualWidgetInvalidCode:
      'widget_code is empty or contains disallowed script tags. Provide clean inline <svg> or semantic HTML/CSS.',
  },

  weread: {
    loginExpired:
      'WeRead login expired and auto-sync is paused. Click "Verify & Renew Connection" or scan the QR code again.',
    loginMissing: 'No WeRead account linked yet. Scan the QR code or paste your Cookie to sign in.',
    leaseBusy: 'WeRead sync is already in progress; please wait.',
    rateLimited:
      'WeRead rate-limited requests (HTTP {status}) and auto-sync is paused. Re-verify connection after cooldown.',
    obsidianAuthGuard:
      'External Obsidian vault guard: WeRead credentials are stored only inside the standalone DSH library.',
    qrSessionInvalid: 'This QR login session is invalid. Please refresh the QR code.',
    defaultUserName: 'WeRead User',
    defaultUserNameWithVid: 'WeRead User ({vid})',
    invalidManualCookie: 'Valid WeRead login credentials not found in input (requires wr_vid and wr_skey).',
    qrFetchFailedHttp: 'Failed to fetch WeRead QR login code (HTTP {status})',
    qrNoUid: 'WeRead did not return a valid QR session UID. You can sign in using browser Cookie below.',
    qrWaitingScan: 'Scan the QR code with WeChat on your phone and confirm WeRead login.',
    qrExpiredRefresh: 'QR code expired. Click "Refresh QR Code" to generate a new one.',
    qrVerifyFailedHttp: 'QR verification failed (HTTP {status}). Please regenerate the QR code later.',
    qrExpiredRescan: 'QR code expired. Click Refresh and scan again.',
    qrConfirmed: 'WeRead QR authorization succeeded! Loading your notebook shelf...',
    qrScanned: 'Scanned. Tap "Confirm Login" in WeChat on your phone.',
    qrWaitingConfirm: 'Waiting for WeChat QR scan confirmation...',
    qrWaitingWithError: 'Waiting for scan ({detail})',
    qrWaitingFallback: 'Waiting for scan...',
    accountChanged: 'Linked WeRead account changed. Please refresh the bookshelf.',
    reasonTimeout: 'request timed out',
    reasonNetwork: 'network request failed',
    routeRequestError: 'WeRead {route} {reason}',
    routeUnavailable: 'WeRead {route} endpoint unavailable ({code})',
    incompleteNotebooks: 'WeRead did not return a complete notebook shelf',
    incompleteShelf: 'WeRead did not return a complete personal bookshelf',
    incompleteReviewsList: 'WeRead returned an incomplete thoughts list; local records preserved',
    incompleteReviewRow: 'WeRead returned malformed thought entries; local records preserved',
    incompleteReviewCount: 'WeRead thought count is incomplete; local records preserved',
    incompleteReviewPagination: 'WeRead thought pagination did not complete; local records preserved',
    invalidBookId: 'Invalid WeRead book ID',
    incompleteBookmarks: 'WeRead returned an incomplete highlight list; local records preserved',
    emptyBookDetail: 'WeRead shelf shows notes, but detail list is empty; local document preserved',
    defaultBookTitle: 'WeRead Book',
    doodleQuoteWithChapter: '{chapter} (Handwritten Doodle)',
    doodleQuoteDefault: 'Handwritten Doodle',
    standaloneOnlyError: 'WeRead sync can only write to the standalone DSH library',
    noNeedRecheck: 'No WeRead login recheck needed right now',
    unverifiableLoginResult: 'WeRead shelf did not return a verifiable login result',
    guardRapidGap: 'Only {seconds}s since the last manual sync',
    guardRecentBurst: '{count} manual requests within the last 10 minutes',
    guardLargeFullSync: 'This full sync will re-fetch {count} books',
    guardFullSyncCooldown: 'A full-shelf overwrite sync already ran within the last 24 hours',
    guardWarningJoiner: ', ',
    guardWarningBody:
      '{reasons}. Frequent WeRead requests in a short window may trigger rate limits or sign-out. Prefer incremental sync or wait a moment; click "I understand the risk, proceed" if you still want to run it.',
    jobInterruptedMessage: 'Host stopped this sync batch; already-imported books remain available.',
    invalidJobId: 'Invalid sync batch ID',
    coolingDown: 'WeRead connection is still in cooldown',
    cannotResumeJob: 'This batch cannot be resumed; start a new incremental sync instead',
    syncIncomplete: 'WeRead sync did not finish',
    scheduledDisabled: 'Scheduled sync is turned off',
    defaultBookTitleFailure: 'WeRead Book',
    syncFailedFallback: 'Sync failed',
  },

  vault: {
    lexicon: {
      harnessDef1:
        'n. Agent runtime harness — a host system orchestrating models, tools, session logs, and plugin lifecycles',
      harnessDef2: 'v. To control and make effective use of resources or capabilities',
      cordisDef1: 'n. A composable plugin microkernel framework built on reversible effects and dependency injection',
      synapseDef1:
        'n. Neural junction; in ReadingSpace, the Staging Board connecting scattered highlights with deep inquiry',
      zettelkastenDef1:
        'n. Luhmann slip-box note method emphasizing atomic cards, personal restatement, and bidirectional links',
      idempotentDef1:
        'adj. Producing the exact same system state whether an operation is applied once or multiple times',
    },
    webArticleDefaultTitle: 'Web Article',
    wereadNotesDefaultTitle: 'WeRead Notes',
    standaloneDirMissing: 'Standalone library directory not found. Please reselect it in Settings -> Storage & Backup.',
    personalSpaceName: 'ReadingSpace Personal Library',
    wereadDefaultChapter: 'Selected Highlights & Thoughts',
    wereadStatHighlights: '{count} highlights',
    wereadStatDoodles: '{count} doodles',
    wereadStatThoughts: '{count} thoughts',
    wereadStatJoiner: ', ',
    wereadSyncHeader: '> Source: WeRead Online Sync{authorPart} · {stats}',
    wereadAuthorPart: ' · Author: {author}',
    wereadDoodleAlt: 'Doodle Note',
    wereadThoughtLine: '**Thought**{datePart}: {content}',
    webSourceLinkLine: '> Source URL: {url}{authorPart}',
    webSourceAuthorPart: ' · Source/Author: {author}',
    webExtractEmptyFallback:
      '(Could not extract body paragraphs; copy the full text from your browser and paste via New Document.)',
    obsidianImportBinaryForbidden:
      'External Obsidian mount read-only guard: place files in the source vault or switch to standalone DSH library to import.',
    binaryOnlyPdfEpub: 'Binary book import supports .pdf and .epub files only',
    pdfSummary: 'PDF Document ({sizeMb} MB)',
    epubSummaryFallback: 'EPUB Book',
    epubSummaryChapters: 'EPUB Book · {count} chapters{publisherPart}',
    obsidianDeleteArchiveForbidden:
      'External Obsidian vault detected: deleting source vault documents is disabled here.',
    obsidianBatchDeleteArchiveForbidden:
      'External Obsidian vault detected: batch-deleting source vault documents is disabled here.',
    obsidianBatchUpdateStatusForbidden:
      'External Obsidian vault detected: batch-updating source vault document status is disabled here.',
    obsidianUpdateTagsForbidden: 'External Obsidian vault detected: editing source vault tags is disabled here.',
    pdfPageHeading: '### Page {page}\n{text}',
    obsidianEssenceWriteForbidden:
      'Safety guard: external Obsidian vault mount mode forbids writing organized docs directly; switch to standalone DSH library.',
    invalidArchiveIdForEssence: 'Invalid archive ID; cannot save organized document',
    archiveNotFound: 'Archive "{id}" not found',
    essenceBodyRequired: 'Organized document body cannot be empty',
    obsidianEssenceDeleteForbidden:
      'Safety guard: external Obsidian vault mount mode forbids deleting organized documents.',
    invalidEssencePath: 'Invalid organized document path',
    essenceTitleWithBook: 'AI Organized Notes · "{title}"',
    essenceTitleFallback: 'AI Organized Notes · {target}',
    dshSessionDefaultTitle: 'DSH Conversation',
    obsidianDeleteHighlightForbidden:
      'Source Obsidian vault detected: deleting original Obsidian ReadingSpace cards is disabled for safety.',
    obsidianBatchUpdateHighlightForbidden:
      'External Obsidian mount read-only guard: switch back to standalone DSH library for batch edits.',
    obsidianBatchDeleteHighlightForbidden:
      'Source Obsidian vault detected: batch-deleting original vault cards is disabled here.',
    obsidianPurgeGuard:
      'Safety guard: .obsidian directory detected; import purge will never run inside an Obsidian vault.',
    obsidianMediaWriteForbidden:
      'External Obsidian vault read-only guard: writing media assets directly to source vault is disabled.',
    imageEmpty: 'Image data cannot be empty',
    imageDecodedEmpty: 'Decoded image payload is empty',
    imageTooLarge: 'Single image cannot exceed 12 MB',
    obsidianEditCommentForbidden: 'External Obsidian mount read-only guard: editing source vault comments is disabled.',
    obsidianEditCardImagesForbidden:
      'External Obsidian mount read-only guard: editing source vault card images is disabled.',
    obsidianDeleteCommentForbidden:
      'External Obsidian mount read-only guard: deleting source vault comments from DSH is disabled.',
    quickNoteDefaultTitle: 'Flash Note',
    imageAltN: 'Attachment {n}',
    obsidianDeleteQuickNoteForbidden:
      'External Obsidian vault guard: deleting source vault notes from DSH is disabled.',
    synapseSnippetDefault: 'Staging Snippet',
    synapseMergedTitle: 'Merged ({count}) · {preview}',
    todoDefaultTitle: 'Reading Todo',
    ideaDefaultTitle: 'Reading Spark',
    synapseConvertSourceQuote: '{content}\n\n> Source: "{sourceTitle}"',
    synapseConvertDefaultSource: 'From Staging Board',
    quickNoteNotFound: 'Spark note or todo not found',
    untitledNode: 'Untitled Node',
    untitledMindMap: 'Untitled Mind Map',
    obsidianVisualChartForbidden:
      'External Obsidian vault read-only guard: chart edits are available only in the standalone DSH library.',
    visualChartDeleted: 'This chart has been deleted',
    visualChartInvalidId: 'Invalid chart ID',
    visualChartInvalidContent: 'Chart content is empty or failed security sanitization',
    untitledVisualChart: 'Untitled Visual Chart',
    obsidianDeleteMindMapForbidden:
      'External Obsidian vault detected: deleting source vault mind maps is disabled here.',
    highlightNotFound: 'Highlight card not found: {id}',
    defaultExcerptSource: 'Reading Excerpt',
    mindMapTitleSuffix: '{source} Mind Map',
    defaultRootTopic: 'Central Topic',
    defaultExcerptNodeText: 'Excerpt Point',
    mergedNodeNoteWithComment: '{quote} (Note: {comment})',
    newMindMapDefaultTitle: 'New Mind Map',
    newNodeDefaultText: 'New Node',
    obsidianModifyMarksForbidden: 'External Obsidian vault guard: modifying external lookup marks is disabled.',
    highlightCardNotFound: 'Matching highlight card not found',
    flashcardQuoteHeading: '**Excerpt Quote**',
    flashcardCommentsHeading: '**Notes & Reflections**',
    obsidianDeleteMarksForbidden: 'External Obsidian vault guard: deleting external lookup marks is disabled.',
    mermaidFallbackNode: 'Node',
    lookupRelatedSummary:
      'Found {count} contextual excerpt(s) containing "{term}" in your library. Click "Ask AI to Explain" for an in-context breakdown.',
    obsidianClearActivityForbidden:
      'External Obsidian vault guard: clearing source vault reading activity from DSH is disabled.',
    obsidianDeletePomodoroForbidden:
      'External Obsidian vault guard: deleting source vault focus records from DSH is disabled.',
    obsidianClearPomodoroForbidden:
      'External Obsidian vault guard: clearing source vault focus records from DSH is disabled.',
    obsidianBackupImportForbidden:
      'Safety guard: external Obsidian mount mode forbids restoring a full backup over the source vault; switch to standalone DSH library first.',
    invalidBackupBundleFormat: 'Invalid backup file format: missing readingspace.dsh.backup marker',
    restoredArchiveTitle: 'Restored Document',
    restoredNoteFallback: 'Restored Note',
    obsidianBackupZipImportForbidden:
      'Safety guard: external Obsidian mount mode forbids restoring a full ZIP backup over the source vault; switch to standalone DSH library first.',
    unzipBackupFailed: 'Failed to extract full library backup ZIP: {detail}',
    invalidBackupZipNoManifest: 'Invalid backup ZIP archive: backup-bundle.json manifest not found',
    invalidBackupZipParseFailed: 'Failed to parse backup-bundle.json inside backup archive',
    webClipDefaultTitle: 'Web Clip',
    webClipSourceLine: '> Source: {url}',
    webClipCommentLine: '\n>\n> — Note: {comment}',
    webClipSnapshotHeading: '## Page Snapshot',
    mnExcerptFallback: 'Excerpt',
    obsidianWeReadImportForbidden:
      'External Obsidian mount read-only guard: switch back to standalone DSH library to import WeRead notes.',
    wereadParseEmpty:
      'No valid WeRead highlights or thoughts detected. Paste the full text exported via WeRead "Copy to Clipboard".',
    wereadImportHeader: '> Source: WeRead Notes Import{authorPart} · {highlights} highlights{thoughtsPart}',
    wereadImportThoughtsPart: ', {count} thoughts',
    wereadImportSummary: 'WeRead Import · {chapters} chapters · {highlights} highlights{thoughtsPart}',
    wereadImportSummaryThoughts: ' · {count} thoughts',
    wereadSyncStandaloneOnly: 'WeRead sync can only write to the standalone DSH library',
    wereadProgressStandaloneOnly: 'WeRead progress can only write to the standalone DSH library',
    localArchiveChanged: 'Local library item changed; please refresh the WeRead shelf',
    wereadAvatarDownloadFailed: 'Failed to download WeRead official-account avatar',
    wereadAvatarWriteFailed: 'Failed to save official-account avatar to local library item',
    obsidianWeReadSyncForbidden:
      'External Obsidian mount read-only guard: switch back to standalone DSH library to sync WeRead notes.',
    wereadBookReviewsHeading: '## Book Reviews',
    wereadReviewStars: '**Rating** {stars} / 5',
    wereadNoNotesYet: 'No synced highlights, doodles, or thoughts for this book yet.',
    wereadOnlineSummary:
      'WeRead · {chapters} chapters · {highlights} highlights{doodlesPart} · {thoughts} thoughts{reviewsPart}',
    wereadOnlineSummaryDoodles: ' · {count} doodles',
    wereadOnlineSummaryReviews: ' · {count} reviews',
    obsidianWeReadResolveForbidden:
      'External Obsidian mount read-only guard: switch back to standalone DSH library to manage synced cards.',
  },
} as const satisfies ExactLocaleSchema<typeof zhHost>
