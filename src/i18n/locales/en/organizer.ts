import type { ExactLocaleSchema } from '../../types.ts'
import type { organizer as zhOrganizer } from '../zh-CN/organizer.ts'

export const organizer = {
  common: {
    bookTitle: '"{title}"',
    listSep: ', ',
    none: '(none)',
    categoryMargin: 'Margin Mark',
    categoryInline: 'Inline Mark',
    styleHighlight: 'Highlight',
    styleUnderline: 'Underline',
    styleWavy: 'Wavy',
    collapse: 'Collapse',
    expand: 'Expand',
    cancel: 'Cancel',
    delete: 'Delete',
    saving: 'Saving…',
    restoreDefault: 'Restore Defaults',
  },

  tags: {
    doodleTag: 'Doodle Notes',
    illustrationAnchor: 'Image',
    aiOrganizeTag: 'AI Note Organizer',
    todoActionTag: 'Note Action',
  },

  templateVariables: {
    symbolTable: {
      label: 'Symbol Table',
      description: 'Auto-injects all currently enabled annotation symbols and AI rules',
    },
    judgmentRules: {
      label: 'Judgment Rules',
      description: 'Auto-injects general interpretation rules and personal-note priority',
    },
    outputPreference: {
      label: 'Save Preference',
      description: 'Auto-injects confirmation behavior and default save targets',
    },
    visualLayoutGuide: {
      label: 'Visual Layout Spec',
      description: 'Auto-injects the preferred Note Board layout and pure-CSS sandbox rules',
    },
    scopeSummary: {
      label: 'Scope Summary',
      description: 'Describes the target scope (a single book or selected highlight cards)',
    },
  },

  outputTargets: {
    visualEssence: {
      label: 'Note Board (Visual Canvas)',
      shortLabel: 'Note Board',
      description: 'Generate an interactive visual Note Board saved in Visual Canvas with bidirectional book links',
    },
    markdownDoc: {
      label: 'Full Digest (Attached to Book)',
      shortLabel: 'Full Digest',
      description: 'Generate a structured Markdown Full Digest attached to the source book for Immersive Reader and TTS',
    },
    cardEnrich: {
      label: 'Card Cleanup & Doodle Enrich',
      shortLabel: 'Card Governance',
      description: 'Remove confirmed test/duplicate noise cards and transcribe right-page text & handwriting into comments',
    },
    quicknoteTodo: {
      label: 'Action Items to Reading Todos',
      shortLabel: 'To Todos',
      description: 'Convert □ action items and implementation intentions into Sparks & Staging → Reading Todos',
    },
    mindmap: {
      label: 'Sync Book Mind Map',
      shortLabel: 'Mind Map',
      description: 'Create or update a structural Mind Map for this book linked to source highlight cards',
    },
  },

  visualLayouts: {
    bentoPoster: {
      label: 'Overview Board (Recommended)',
      shortLabel: 'Overview Board',
      description: 'Modular grid showing core arguments, handwritten notes, Q&A, and action items',
      promptSpec:
        'Use a modular Bento-grid "Overview Board" layout: hero thesis cards spanning 7-8 columns in 20-22px bold serif, key metrics in 24-28px monospace numerals, concise inline SVG diagrams and handwritten-note callouts, plus Q&A and action checklists at the bottom; provide pure-CSS `<input type="radio">` tabs for "Overview / Self-Test Q&A / Actions & Cleanup".',
    },
    mentalModelAtlas: {
      label: 'Concept Atlas',
      shortLabel: 'Concept Atlas',
      description: 'One concept per card with a minimalist logic diagram and page anchors',
      promptSpec:
        'Use a "Concept Atlas" layout (2-column or responsive card grid): distill the book into 4-6 concept cards, each featuring a crisp high-contrast geometric inline SVG diagram (curve, breakdown, loop, 2x2 matrix, etc.), one crisp takeaway, source page anchor, and personal commentary.',
    },
    swissCornell: {
      label: 'Cornell Two-Column',
      shortLabel: 'Cornell Columns',
      description: 'Left cue index & symbol directory, right structured arguments & notes',
      promptSpec:
        'Use a "Cornell Two-Column" layout (~30% left cue rail + ~70% right main column): left column holds bibliographic metadata, distillation stats, and symbol cue directory; right column presents core claims, key quotes, margin notes, and collapsible answers.',
    },
    timelineRecall: {
      label: 'Reading Trail & Recall',
      shortLabel: 'Trail & Recall',
      description: 'Follows reading order on the left with collapsible recall flashcards on the right',
      promptSpec:
        'Use a "Reading Trail & Recall" two-column layout: left column traces the reader\'s questions and insights in chapter order; right column formats questions, challenges, and self-test items as `<details><summary>` collapsible flashcards with `<input type="checkbox">` action checkboxes.',
    },
  },

  scopeRulePresets: {
    sentence: {
      label: 'Sentence / Highlight Span',
      value: 'Exact highlighted or adjacent phrase defines the scope boundary',
    },
    paragraph: {
      label: 'Full Paragraph',
      value: 'The entire paragraph containing the mark',
    },
    autoPosition: {
      label: 'Auto by Position (Heading->Section / Start->Paragraph / Margin->Line)',
      value: 'Drawn in the margin; infer section, paragraph, or line automatically by placement',
    },
    circled: {
      label: 'Circled Region (Inline Mark)',
      value: 'The text region enclosed by lines or circles defines the full boundary',
    },
    locationOnly: {
      label: 'Position / Progress Marker Only',
      value: 'Record location, page number, or date reference in place',
    },
  },

  symbols: {
    ebookCore: {
      symbol: 'Highlight',
      label: 'Core Points',
      scopeRule: 'Exact highlighted or adjacent phrase defines the scope boundary',
      actionPrompt: 'File under "Core Points", distill complete thesis assertions, and keep source chapter references',
    },
    ebookEvidence: {
      symbol: 'Underline',
      label: 'Key Evidence',
      scopeRule: 'Exact highlighted or adjacent phrase defines the scope boundary',
      actionPrompt: 'File under "Key Evidence & Cases", nest under the matching claim as factual and data support',
    },
    ebookQuestion: {
      symbol: 'Wavy',
      label: 'Questions & Doubts',
      scopeRule: 'Exact highlighted or adjacent phrase defines the scope boundary',
      actionPrompt: 'File under "Questions & Reflections", explain underlying mechanisms or hidden assumption boundaries',
    },
    ebookThought: {
      symbol: 'Note',
      label: 'Personal Thoughts & Actions',
      scopeRule: 'The entire paragraph containing the mark',
      actionPrompt: 'Preserve personal thoughts and ideas verbatim first; distill actionable intent into executable todos',
    },
    paperStar: {
      label: 'Core Key Point',
      scopeRule: 'Drawn in the margin; infer section, paragraph, or line automatically by placement',
      actionPrompt: 'File under "Core Points", extract key conclusions, and preserve source page numbers',
    },
    paperQuestion: {
      label: 'Open Question',
      scopeRule: 'Drawn in the margin; infer section, paragraph, or line automatically by placement',
      actionPrompt: 'File under "Q&A Table", add necessary context, and provide a clear answer',
    },
    paperAlert: {
      label: 'Important Alert',
      scopeRule: 'Drawn in the margin; infer section, paragraph, or line automatically by placement',
      actionPrompt: 'File under "Highlights & Caveats", call out turning points, counter-intuitive claims, or pitfalls',
    },
    paperTerm: {
      label: 'Key Term',
      scopeRule: 'Exact highlighted or adjacent phrase defines the scope boundary',
      actionPrompt: 'File under "Glossary", give a concise definition, contextual meaning, and contrast with related concepts',
    },
    paperTodo: {
      label: 'Action Todo',
      scopeRule: 'The entire paragraph containing the mark',
      actionPrompt: 'File under "Action Checklist", turn into actionable steps ready to sync into Reading Todos',
    },
    paperQuote: {
      label: 'Memorable Quote',
      scopeRule: 'Exact highlighted or adjacent phrase defines the scope boundary',
      actionPrompt: 'Preserve quotable original lines with citations and add a one-line reflection if helpful',
    },
    acadRq: {
      label: 'Research Question',
      scopeRule: 'The entire paragraph containing the mark',
      actionPrompt: 'File under "Research Question & Motivation", extract core problem, gap, and hypothesis',
    },
    acadMethod: {
      label: 'Core Method',
      scopeRule: 'Drawn in the margin; infer section, paragraph, or line automatically by placement',
      actionPrompt: 'File under "Method & Mechanism", outline framework workflow, variables, and novel contributions',
    },
    acadFinding: {
      label: 'Empirical Finding',
      scopeRule: 'The entire paragraph containing the mark',
      actionPrompt: 'File under "Key Findings & Data", preserve headline metrics, comparisons, and statistical results',
    },
    acadLimit: {
      label: 'Limitation & Critique',
      scopeRule: 'Exact highlighted or adjacent phrase defines the scope boundary',
      actionPrompt: 'File under "Limitations & Critique", surface assumptions, sample bias, and boundary conditions',
    },
    acadCite: {
      label: 'Key Citation',
      scopeRule: 'Exact highlighted or adjacent phrase defines the scope boundary',
      actionPrompt: 'File under "Reusable Quotes & Terms", keep exact wording and page numbers for future writing',
    },
    acadAction: {
      label: 'Follow-Up Task',
      scopeRule: 'The entire paragraph containing the mark',
      actionPrompt: 'File under "Follow-Up & Replication Todos", turn into checkable reading or experiment tasks',
    },
  },

  presets: {
    ebookMinimal: {
      title: 'E-Book Starter (4 Marks)',
      badge: 'Recommended',
      description: 'Maps directly to native Highlight, Underline, Wavy, and Note—ready out of the box with no extra symbols to memorize',
      judgmentRules:
        '1. Route by digital annotation style: Highlight maps to core points, Underline to evidence/cases, and Wavy to questions/critique.\n2. Prioritize personal notes: preserve every manual note and margin handwriting verbatim; route follow-up questions or plans into Q&A or todos.\n3. Handwritten marks reference: when hand-drawn symbols or circles appear, classify using enabled symbol rules and nearby context.',
    },
    paperGeneral: {
      title: 'Paper / Handwriting Starter (6 Marks)',
      badge: 'Doodle / Paper',
      description: 'Common book-reading marks (★ Key, ? Question, ! Alert, ○ Term, □ Todo, — Quote), freely editable',
      judgmentRules:
        '1. Combine margin and inline marks: outer margin symbols indicate intent, while inline underlines or circles define the exact text span.\n2. Prioritize handwritten margin notes: preserve handwritten text verbatim and include follow-up questions in Q&A.\n3. Edit or trim symbols anytime, or use "Let AI Customize" to generate rules tailored to your workflow.',
    },
    academic6: {
      title: 'Academic Paper Deep-Read (6 Marks)',
      badge: 'Papers / Research',
      description: 'Focuses on Research Question, Core Method, Empirical Findings, Limitations, Key Citations, and Follow-Up',
      judgmentRules:
        '1. Route by scholarly argument structure: separate Research Questions (RQ), methodology, empirical evidence, and boundary limitations.\n2. Preserve page numbers and exact wording for citations to support literature reviews.\n3. Add alternative explanations or counterexamples for limitations, and convert verification items into action checklists.',
    },
  },

  modes: {
    symbolStructured: {
      title: 'Structured Columns',
      shortLabel: 'Structured',
      description: '[Default] Deduplicate & clean noise + Vision/OCR doodle completion + symbol-structured dual output (Note Board + Full Digest)',
      skillTemplate: `# Organize Mode: Structured Columns (Deep Reading Review)

{{scope_summary}}

## 1. Data Fetch & Multimodal Vision Verification
1. Always call \`rs_get_note_organize_bundle\` first to retrieve structured highlights, annotation styles, pre-screened noise candidates, local absolute paths of doodle images, and local OCR text (when available).
2. When doodle images (\`absImagePath\`) exist:
   - If the active model supports Vision, inspect key doodle images (especially dual-page landscape snapshots with \`needsRightPageCompletion: true\`) to transcribe circled right-page printed text and margin handwriting, and recognize hand-drawn symbols via the table below.
   - If running on a text-only model and \`ocrText\` is present, combine OCR text with existing highlight context; if images cannot be parsed, fall back cleanly to text-only mode and state the count of unparsed images in the header without inventing unseen text.

## 2. Annotation Symbol System (Synced Live with User Settings)
{{symbol_table}}

### General Judgment Rules
{{judgment_rules}}

## 3. Dual-View Quality Standards
- **Full Digest (Markdown attached to the source book)**:
  1. Top metadata table + \`> [!IMPORTANT]\` three-sentence executive summary;
  2. **1. My Notes & Reflections**: table preserving all user handwritten notes and original ideas verbatim, with location anchors and extensions;
  3. **2. Core Argument Architecture**: write section headings as complete thesis assertions; bold only decisive phrases in quotes;
  4. **3. Q&A & Concept Clarifications**: two-column table with trigger questions/terms on the left and mechanism explanations on the right;
  5. **4. Doubts & Boundary Analysis**: examine hidden assumptions, counterexamples, and scope limits for skeptical marks;
  6. **5. Action Checklist**: use "Trigger Scenario -> Concrete Action" checkboxes ready for Reading Todos;
  7. **6. Source Card Governance Checklist**: clearly list proposed test/duplicate/fragment cleanups and doodle transcriptions—never delete cards without confirmation.
- **Note Board (saved to Visual Canvas with \`kind: "essence"\`)**:
  - {{visual_layout_guide}}
  - Strictly obey sandbox constraints: zero \`<script>\`, zero external assets, host adaptive theme CSS variables (\`--color-background-primary/secondary\`, \`--color-text-primary/secondary/tertiary\`, \`--color-border-tertiary\`), and pure-CSS interactions (\`<input type="radio">\`, \`<details>\`, \`<input type="checkbox">\`).

## 4. Preview & Confirmation Protocol
{{output_preference}}
- Before writing or deleting anything, **present clear cleanup recommendations and a structured summary in chat, then call \`rs_propose_note_organization\` to render the interactive preview & confirmation card** so the user can toggle Note Board, Full Digest, noise cleanup, enrichments, and todos; if the user explicitly confirms in text, you may also call \`rs_apply_note_organization\` for atomic persistence.`,
    },
    cleanAndEnrich: {
      title: 'Clean & Enrich',
      shortLabel: 'Clean & Enrich',
      description: 'Target test cards, overlapping doodles, rv- duplicates, and broken fragments; backfill right-page text/handwriting and normalize #tags',
      skillTemplate: `# Organize Mode: Clean & Enrich (Card Pool Governance First)

{{scope_summary}}

## 1. Data Audit
- Call \`rs_get_note_organize_bundle\` first to fetch all cards, pre-screened \`noiseCandidates\`, and \`doodleCandidates\`.
- Using Vision or local OCR text, verify whether each doodle snapshot suffers from left-page anchors missing right-page circled text and handwritten notes.

## 2. Symbol Recognition & Tag Normalization Reference
{{symbol_table}}

### Judgment Rules
{{judgment_rules}}

## 3. Governance Deliverables
1. **Noise Cleanup Checklist**: audit handwritten test cards, stale overlapping doodle snapshots, \`rv-\` duplicate entries, and accidental fragments with "Keep vs Remove" recommendations and brief reasons.
2. **In-Place Dual-Page Doodle Transcription**: draft clean comments for incomplete doodle cards (separating \`[Right-Page Quote]\` and \`[Handwritten Note]\`) so full-text search hits them reliably.
3. **Topic #Tag Normalization**: consolidate verbose chapter-name tags into concise, reusable cross-book topic tags.
4. Optionally include a concise Full Digest and visual Note Board.

## 4. Confirmation & Execution
{{output_preference}}
- Call \`rs_propose_note_organization\` to present the complete checklist of noise removals and card enrichments for user confirmation; never delete original cards without explicit approval.`,
    },
    insightSynthesis: {
      title: 'Topic Synthesis',
      shortLabel: 'Synthesis',
      description: 'Break the original chapter order, reorganize around personal insights, and cross-search related books in your Library',
      skillTemplate: `# Organize Mode: Topic Synthesis (Writing & Cross-Book Research)

{{scope_summary}}

## 1. Gather Source Material & Cross-Search Library
1. Call \`rs_get_note_organize_bundle\` to read this book's highlights, handwritten notes, and doodle snapshots.
2. Extract recurring motifs from personal notes and key marks, then proactively call \`rs_search_knowledge\` across the entire ReadingSpace Library to surface corroborating or contrasting books and past highlights.

## 2. Symbol Semantic Reference
{{symbol_table}}

### Judgment Rules
{{judgment_rules}}

## 3. Topic Synthesis Standards
1. **Break Chapter Order**: reorganize around 3-5 of the reader's core insights/questions, explicitly labeling "Author Claim", "My Synthesis", and "Cross-Book Link".
2. **Highlight Reusable Writing Material**: expand original thoughts and high-value quotes into an outline-ready argumentative skeleton.
3. **Dual-View Output**: prepare both a structured thematic Markdown Full Digest and a high-contrast visual theme matrix board ({{visual_layout_guide}}).

## 4. Preview & Save Confirmation
{{output_preference}}
- Present the thematic outline and cross-book connections in chat first, then call \`rs_propose_note_organization\` for user preview and confirmation.`,
    },
    onePageBrief: {
      title: 'One-Page Brief',
      shortLabel: '1-Page Brief',
      description: 'Fast pre-meeting or review recap: 1-sentence essence + 3-part core logic + Top 5 quotes + 3 ready actions + single-screen board',
      skillTemplate: `# Organize Mode: One-Page Brief (High-Signal 3-Minute Review)

{{scope_summary}}

## 1. Fetch Material
- Call \`rs_get_note_organize_bundle\` to load target cards (skip noise/test cards and prioritize high-signal marks and personal notes).

## 2. Symbol Quick Reference
{{symbol_table}}

### Judgment Rules
{{judgment_rules}}

## 3. One-Page Structure
1. **One-Sentence Essence**: capture the core problem and solution in a single crisp sentence.
2. **Three-Part Core Logic**: Root Cause -> Core Mechanism -> Boundary Conditions (at most 3 lines per part).
3. **Top 5 Key Quotes & My Notes**: keep the 5 densest excerpts worth rereading alongside personal notes.
4. **3 Ready-to-Use Actions**: use "Trigger -> Action" format ready to convert into Reading Todos.
5. **Single-Screen Minimal Note Board**: {{visual_layout_guide}} (compact and scannable at a glance).

## 4. Preview & Save Confirmation
{{output_preference}}
- Output a concise brief in chat and call \`rs_propose_note_organization\` so the user can save to Visual Canvas and Full Digest in one click.`,
    },
    paperPhotoScan: {
      title: 'Paper Book Photo',
      shortLabel: 'Paper Photo',
      description: 'For physical book photos: pure-pixel dewarping & color sticky-note cleanup + full raw evidence archive + dual-view pin/overview board',
      skillTemplate: `# Organize Mode: Paper Book Photo (Unified Paper & E-Book Pipeline)

{{scope_summary}}

## 1. Page Photo Preprocessing & Evidence Fidelity Boundary
1. **Input Recognition**: designed for **physical book photos** uploaded directly or attached to highlight cards (full pages, half pages, paragraphs, figures, or sticky-note close-ups are all handled within the captured region without requiring full borders or page numbers).
2. **Pure-Pixel Dewarping & Local Evidence Crops**:
   - If a local pure-pixel page dewarping CLI is available (\`READINGSPACE_SCAN_SCRIPT\` env var or \`scan-book-page\` in PATH), run it first for **non-generative line dewarping, finger/gutter removal, and Lab color-preserving background whitening** (\`--preset color-scan\` for yellow sticky notes and color pens; \`--preset crisp-gray\` for monochrome pages), and crop high-res original-pixel regions for every mark;
   - If no local dewarping script is installed, read the original photo directly with a Vision model or apply lightweight non-generative deskewing; **never use generative image redraws as OCR input or as forged handwriting evidence**.
3. **Optional Library Cross-Check**: check \`rs_search_knowledge\` or \`rs_list_archives\` to see if an EPUB/PDF of the same book exists locally; if so, use it only to verify blurry printed words or exact page numbers—never overwrite unphotographed areas or text hidden under sticky notes.
4. **Complete Inventory & Uncertainty Tagging**: register every visible mark within the shot (underlines, circles, question marks, arrows, sticky notes, figure notes) without dropping items; never guess text covered by sticky notes; mark illegible handwriting clearly as "[Needs Verification]".

## 2. Annotation Symbol System (Shared Dynamically with E-Book Mode)
{{symbol_table}}

### General Judgment Rules
{{judgment_rules}}

## 3. Unified Downstream Dual-View Output
- **Full Digest (Markdown attached to the source book)**:
  1. Top metadata table (title, page range, scan method, symbol convention) + \`> [!IMPORTANT]\` three-sentence executive summary;
  2. **1. Raw Reading Archive (Evidence Layer)**: list every mark in page order with ID (e.g. \`P027-01\`), original-pixel crop reference, exact quote, mark type, and verbatim handwriting (append without overwriting history);
  3. **2. Handwritten Dialogue with the Book**: highlight sticky notes and margin questions, clearly separating author claim, user note, and AI analysis;
  4. **3. Core Argument Architecture**: write headings as complete thesis assertions and bold only decisive phrases;
  5. **4. Q&A & Concept Table**: Cornell two-column cue Q&A (left: trigger question & page | right: mechanism & direct answer);
  6. **5. Doubts & Boundary Guardrails**: dissect underlying premises and failure counterexamples;
  7. **6. Action Checklist**: "Trigger Scenario -> Concrete Action" checkboxes ready for Reading Todos.
- **Note Board (saved to Visual Canvas with \`kind: "essence"\`)**:
  - Use a **pure-CSS zero-script dual-perspective toggle** (\`<input type="radio">\` + \`<label>\`, zero \`<script>\`, zero external assets, adaptive host theme variables):
    - **View 1 "Page Pin-to-Note Comparison"**: on wide screens, sticky left full-page scan with numbered \`.pin\` dots (plus a pure-CSS \`<input type="checkbox">\` show/hide toggle to avoid occluding text), paired with right-side interpretation cards (embedding key phrase, verbatim handwriting, \`<details>\` original-pixel crop, and AI breakdown; clicking a pin highlights the card via \`:target\`); collapses cleanly to one column on narrow screens;
    - **View 2 "Overview & Self-Test"**: follow {{visual_layout_guide}} to present core claims, handwritten highlights, \`<details><summary>\` active-recall Q&A cards, and boundary guardrails;
    - Accumulate pages incrementally when new photos are added without discarding earlier pages.

## 4. Preview & Save Confirmation
{{output_preference}}
- Present the raw archive verification summary and digest preview in chat first, then call \`rs_propose_note_organization\` to render the interactive save confirmation card (if the physical book has no Library entry yet, ask whether to create one or attach to an existing book first).`,
    },
  },

  defaults: {
    fallbackScopeRule: 'Infer scope by placement',
    fallbackActionPrompt: 'File under "{label}"',
  },

  patchDiff: {
    switchPreset: 'Switch symbol preset to "{title}"',
    replaceSymbols: 'Replace with {count} custom annotation symbols',
    removeSymbols: 'Remove symbols: {labels}',
    updateSymbol: 'Update symbol "{symbol} {label}" -> {action}',
    addSymbol: 'Add symbol "{symbol} {label}" -> {action}',
    updateJudgmentRules: 'Update general judgment rules',
    updateMode: 'Update organize mode "{title}"',
    addMode: 'Add organize mode "{title}"',
    setDefaultMode: 'Set default organize mode to "{title}"',
    setDefaultVisualLayout: 'Set default visual layout to "{label}"',
    setSaveBehaviorAsk: 'Set save behavior to "Preview & ask every time"',
    setSaveBehaviorDefault: 'Set save behavior to "Pre-select default targets"',
    setDefaultTargets: 'Update default save targets to: {labels}',
    keepCurrent: 'Keep current configuration and refresh AI Note Organizer rules',
  },

  aiCustomizePrompt: {
    optimize:
      'Please help me optimize my ReadingSpace "AI Note Organizer" configuration (annotation symbol library, organizing modes, and Note Board layout).\n- Currently enabled symbols ({count}): {symbols}\n- Current default mode: {modeTitle} | Default layout: {layoutLabel}\n1. Ask 1-2 short questions first (multiple choice or concise options) to confirm which habits I want to keep, simplify, or add, along with my preferred output style.\n2. Once you have my preferences, call `rs_propose_note_organizer_config` at the end of your reply to show an interactive Config Preview & Confirmation Card so I can review and apply in one click (or call `rs_update_note_organizer_config` directly if I confirm in text).',
    onboard:
      'Act as my ReadingSpace "AI Note Organizer" setup guide and help me tailor an annotation symbol library and organizing workflow to my reading habits.\n1. Start with 2-3 concise questions (interactive choices or short options recommended):\n   - How do I mostly read and annotate? (E-book highlights / WeRead handwritten doodles / Physical book photos / Academic PDFs / Mixed)\n   - What matters most after organizing? (Quick key-point review / Q&A & self-test / Action checklists / Cross-book topic synthesis)\n   - Do I have personal symbols or color meanings, or prefer starting from a built-in preset?\n2. Based on my answers, design a clean, easy-to-use setup and call `rs_propose_note_organizer_config` to render an interactive AI Note Organizer Config Confirmation Card at the end of your reply so I can apply it in one click (or call `rs_update_note_organizer_config` directly if I confirm in text).',
  },

  skill: {
    emptySymbolTable:
      '(No annotation symbols are currently enabled; organize strictly by semantic importance, personal notes, questions, and action items.)',
    tableHeader: '| # | Symbol / Mark | Category | Semantic Name | Scope Rule | AI Organize Action | Digital Link |',
    outputPrefUseDefault:
      'User prefers "pre-select default targets and save upon confirmation": default targets are [{targets}]. Present a clear preview and noise checklist in chat, then call `rs_propose_note_organization` with these targets pre-checked for one-click confirmation.',
    outputPrefAskEveryTime:
      'User prefers "ask before every save": default reference targets are [{targets}]. Output cleanup suggestions and a structured preview in chat, call `rs_propose_note_organization` to render the interactive save confirmation card, and ask in one sentence which artifacts to save and whether to clean noise cards.',
    visualLayoutGuide: 'Default Note Board layout: [{label} (`{id}`)] — {spec}',
    defaultScopeSummary:
      'Scope: operate on the user-specified Library book (`archiveId` / title) or selected highlight cards (`highlightIds`).',
    otherModesHeading: '## Other Available Organize Modes (Use When Explicitly Requested)',
    otherModeItemHeading: '### Mode `{id}` · {title}',
    title: '# ReadingSpace AI Note Organizer Skill (`readingspace-note-organizer`)',
    subtitle:
      '> Dynamically synthesized from the user\'s symbol library and organize modes under Settings -> AI Models & Prompts -> AI Note Organizer; changes apply immediately.',
    constraintsHeading: '## Tool Coordination Constraints',
    constraintDualInput:
      '- **Dual-Input Auto Routing (E-Book / WeRead <-> Paper Book Photos)**: When organizing ReadingSpace books or synced WeRead highlights, call `rs_get_note_organize_bundle` first to load cards, noise pre-screening, local doodle image paths, and local OCR text in one pass; when the user uploads or specifies **physical book photos**, automatically switch to the `paper-photo-scan` flow below for pure-pixel dewarping/faithful vision reading, then converge into the unified Note Board and Full Digest outputs.',
    constraintMultimodal:
      '- **Multimodal & Graceful Fallback**: When highlights include doodle snapshots or paper photos and the active model supports Vision, inspect key original images to verify circled right-page text, margin handwriting, and sticky notes (anchor OCR and cropped evidence strictly to original pixels—never substitute generative redraws); on text-only models without local OCR, complete a lossless text-based organization using existing anchors/notes and clearly note the count of unparsed images.',
    constraintSafety:
      '- **Persistence Safety Boundary**: Prefer calling `rs_propose_note_organization` to show a preview and interactive save confirmation card at the end of your reply; only call `rs_apply_note_organization` directly after explicit user confirmation (`confirmCleanHighlights: true` is mandatory before deleting noise cards). Never modify files inside an external `.obsidian` vault.',
    constraintCustomize:
      '- **AI-Guided Configuration & Optimization**: When the user wants to customize, simplify, or adjust symbols, modes, or visual layouts, confirm preferences with 2-3 brief questions first, then call `rs_propose_note_organizer_config` to render a config diff confirmation card (or call `rs_update_note_organizer_config` directly if the user already gave explicit instructions).',
    currentModeHeading: '## Active Default Mode: `{id}` · {title}',
  },

  ocrInstallPrompt: {
    win32:
      'Please check the package manager on my Windows machine (such as winget or scoop), help me install the open-source OCR engine Tesseract along with Simplified Chinese (chi_sim) and English (eng) language packs, configure PATH, and verify recognition with a test command. Tell me the exact commands and ask for my confirmation before running them.',
    linux:
      'Please check the package manager on my Linux system (such as apt, dnf, or pacman), help me install the open-source OCR engine Tesseract along with Simplified Chinese (chi_sim) and English (eng) language packs, and verify recognition after installation. Tell me the exact commands and ask for my confirmation before running them.',
    darwin:
      'Please check the CLI environment on my macOS machine (such as Homebrew), help me install the open-source OCR engine Tesseract along with Simplified Chinese (chi_sim) and English (eng) language packs, and verify recognition after installation. Tell me the exact commands and ask for my confirmation before running them.',
  },

  chatPrompt: {
    scopeArchive:
      'Please use the `readingspace-note-organizer` skill with mode [{modeTitle} (modeId: {modeId})] to organize all highlights and notes from "{archiveTitle}" (archiveId: `{archiveId}`).',
    scopeSelection:
      'Please use the `readingspace-note-organizer` skill with mode [{modeTitle} (modeId: {modeId})] to organize the {count} selected highlight cards (highlightIds: {ids}).',
    step1:
      '1. Call `rs_get_note_organize_bundle` first to load full highlights, noise pre-screening, and doodle image/OCR info; prefer Note Board layout [{layoutLabel} (`{layoutId}`)].',
    step2OcrReady:
      '2. This scope includes {count} doodle/page snapshots: if the active model supports Vision, inspect the original images directly for handwritten marks and right-page text, cross-checking with the returned local OCR text.',
    step2OcrMissing:
      '2. This scope includes {count} doodle/page snapshots (local OCR is not installed): if the active model supports Vision, read the images directly to transcribe handwriting and right-page text; on text-only models, use lossless fallback and note the unparsed image count at the top.',
    step3:
      '3. Present cleanup suggestions and a structured preview in your reply first, then call `rs_propose_note_organization` to render the interactive save confirmation card before saving or deleting anything.',
  },

  noise: {
    doodlePlaceholder: '[Doodle Page]',
    testCard: 'Likely test / scribble card',
    shortFragment: 'Tiny fragment highlight (no note)',
    duplicateReview: 'Duplicate thought entry matching main highlight (rv-)',
    duplicateDoodle: 'Stale overlapping doodle card in same chapter',
  },

  env: {
    currentSystem: 'Current OS',
    availableFallback: 'available',
    scanToolReady: 'Paper-page pure-pixel dewarping script ready ({command} · supports flattening & color sticky-note cleanup)',
    scanToolMissing:
      'No local paper-page dewarping script detected (optional: configure scan-book-page or READINGSPACE_SCAN_SCRIPT; Vision models can read original photos directly)',
    ocrMissing:
      'Local OCR not detected (optional fallback for text-only models; Vision models read images directly)',
    ocrMissingChiSim:
      'Tesseract detected ({version}), but Simplified Chinese pack chi_sim is missing — consider installing it for Chinese text',
    ocrReadyWithEng: 'Local OCR ready ({version} · supports chi_sim / eng)',
    ocrReadyChiOnly: 'Local OCR ready ({version} · supports chi_sim)',
  },

  service: {
    missingTargetError: 'Specify an archiveId / book title, or pass highlightIds to organize',
    defaultVisualTitleWithBook: 'Note Board · "{title}"',
    defaultVisualTitle: 'AI Note Board',
    defaultDocTitleWithBook: 'AI Organized Notes · "{title}"',
    defaultSelectionDocTitle: 'Selected Highlights Digest',
    defaultDocAuthor: 'ReadingSpace AI Note Organizer',
    skippedUnconfirmedClean:
      'Skipped cleaning {count} noise card(s): explicit user confirmation (confirmCleanHighlights: true) is required before deletion',
    mindMapJsonLabel: 'AI Note Organizer MindMap rootJson',
    defaultMindMapTitleWithBook: 'Note Mind Map · "{title}"',
  },

  settings: {
    title: 'AI Note Organizer',
    statusBadge: '{count} symbols active · {mode}',
    subtitle:
      'Works with both e-book/WeRead doodles and paper book photos: cleans noise, completes handwritten notes, and builds a Note Board plus an attached Full Digest. Saves take effect immediately without restarting DSH.',
    restoreAllAria: 'Restore all AI Note Organizer defaults',
    restoreAllTitle: 'Restore starter symbols, 5 built-in modes, and default layout (keeps custom modes)',
    toastRestoredAll: 'Restored all AI Note Organizer defaults',

    bannerTitle: 'Not sure how to configure? Let AI set it up in a few questions',
    bannerDesc:
      'Skip manual forms: AI asks about your reading media and review habits, generates a config preview card in chat, and applies it in one click.',
    aiOnboardAria: 'Let AI customize my note organizer setup',
    aiOnboardTitle: 'Start a guided DSH chat where AI asks your reading preferences and configures symbols & layout',
    aiOnboardLabel: 'Let AI Customize',
    aiOptimizeAria: 'Optimize current config with AI',
    aiOptimizeTitle: 'Send your current symbols and layout to chat to simplify or refine them in plain language',
    aiOptimizeLabel: 'Optimize with AI',
    composerOnboardLabel: 'AI Customize Note Organizer',
    composerOptimizeLabel: 'AI Optimize Note Organizer',
    toastOnboardInserted: 'Inserted setup guide into DSH composer — send it and AI will configure everything in 2-3 questions',
    toastOptimizeInserted: 'Inserted optimization prompt into DSH composer — add any tweaks you want',
    toastCustomizeCopied: 'Copied AI setup prompt — paste and send in DSH chat',

    step1Title: '1. Choose a Symbol Preset (Ready out of the box, saved locally)',
    customSystemBadge: 'Using local custom symbol system',
    applyPresetAria: 'Apply symbol preset: {title}',
    toastPresetApplied: 'Switched to "{title}" and applied immediately',

    step2Title: '2. Default Organize Mode',
    setDefaultModeAria: 'Set "{title}" as default organize mode',
    toastDefaultModeSwitched: 'Default organize mode switched to "{title}"',

    step3Title: '3. Default Note Board Layout',
    selectLayoutAria: 'Select Note Board layout: {label}',
    toastLayoutSwitched: 'Default Note Board layout switched to "{label}"',

    step4Title: '4. Save Confirmation & Default Targets',
    step4Desc: 'A preview is always shown first, and noise-card deletion always requires your explicit checkbox confirmation',
    saveBehaviorGroupAria: 'Save confirmation strategy',
    saveBehaviorAsk: 'Ask before each save',
    saveBehaviorDefault: 'Pre-select defaults',
    toastSaveBehaviorSwitched: 'Save confirmation switched to "{label}"',
    toastKeepOneTarget: 'Keep at least one default save target',
    toastTargetsUpdated: 'Default save targets updated and applied',

    symbolsDrawerCollapseAria: 'Collapse custom annotation symbols',
    symbolsDrawerExpandAria: 'Expand custom annotation symbols',
    symbolsDrawerTitle: 'Advanced: Custom Annotation Symbol Library',
    symbolsDrawerStats: '{enabled}/{total} enabled (Margin {margin} · Inline {inline})',
    expandEdit: 'Expand & Edit',
    symbolFilterGroupAria: 'Filter symbols by placement',
    filterAll: 'All ({count})',
    filterMargin: 'Margin ({count})',
    filterInline: 'Inline ({count})',
    addSymbolAria: 'Add annotation symbol',
    addSymbolTitle: 'Add a personal annotation symbol and AI rule',
    addSymbolLabel: 'Add Symbol',
    restoreSymbolsAria: 'Restore default starter symbols',
    restoreSymbolsTitle: 'Restore default e-book starter symbols (keeps custom symbols)',
    restoreSymbolsLabel: 'Restore Starter',
    toastSymbolsRestored: 'Restored default starter symbols (custom symbols kept)',

    addSymbolHeading: 'New Custom Annotation Symbol',
    fieldSymbolHint: 'Symbol (e.g. ※ / !!)',
    fieldSymbolPlaceholder: 'e.g. ※',
    fieldLabel: 'Semantic Name',
    fieldLabelPlaceholder: 'e.g. Golden Quote',
    fieldCategory: 'Placement',
    optionMarginFull: 'Margin Mark (outside the text)',
    optionInlineFull: 'Inline Mark (on the text itself)',
    fieldActionPromptCore: 'How AI should organize it (Core Action)',
    fieldActionPromptPlaceholder: 'e.g. File under "Quotes" with original sentence and citation for writing',
    fieldScopeQuickSelect: 'Scope Rule (Quick Presets)',
    optionCustomRule: 'Custom rule',
    fieldScopeExtra: 'Scope Details (Optional)',
    cancelAddSymbolAria: 'Cancel adding symbol',
    confirmAddSymbolAria: 'Confirm adding symbol',
    confirmAddSymbolTitle: 'Save and enable this custom symbol',
    confirmAddSymbolLabel: 'Add & Apply',
    toastSymbolRequired: 'Please enter both symbol and semantic name',
    toastSymbolEditRequired: 'Symbol and semantic name cannot be empty',
    toastSymbolCreated: 'Added custom symbol "{label}" and applied immediately',
    toastSymbolSaved: 'Saved symbol "{label}" and applied immediately',
    toastSymbolReordered: 'Updated symbol order',
    toastSymbolEnabled: 'Enabled symbol "{label}"',
    toastSymbolDisabled: 'Disabled symbol "{label}"',
    toastSymbolDeleted: 'Deleted custom symbol "{label}"',

    enableSymbolAria: 'Enable symbol {label}',
    customBadge: 'Custom',
    moveUpAria: 'Move symbol {label} up',
    moveUpLabel: 'Up',
    moveDownAria: 'Move symbol {label} down',
    moveDownLabel: 'Down',
    editSymbolAria: 'Edit symbol {label}',
    editSymbolTitle: 'Edit symbol rule and AI action',
    editLabel: 'Edit',
    deleteSymbolAria: 'Delete custom symbol {label}',
    deleteSymbolTitle: 'Delete this custom symbol',
    aiActionLine: 'AI Action: {action}',
    fieldSymbolForm: 'Symbol / Mark',
    fieldSymbolFormPlaceholder: 'e.g. ★ | ☆',
    fieldLabelEditPlaceholder: 'e.g. Key Mastery',
    optionMarginShort: 'Margin (outside)',
    optionInlineShort: 'Inline (on text)',
    fieldLinkedStyle: 'Linked Digital Style',
    optionUnlinked: 'None',
    fieldLinkedColor: 'Linked Color',
    fieldActionPromptEdit: 'How AI should organize it (Action)',
    fieldActionPromptEditPlaceholder: 'Tell AI how to classify and summarize items with this mark',
    fieldScopeQuickEdit: 'Scope Rule (Quick Select)',
    fieldScopeDetail: 'Scope Rule Details',
    fieldScopeDetailPlaceholder: 'Describe how to determine the marked range',
    cancelEditSymbolAria: 'Cancel editing symbol',
    saveSymbolAria: 'Save symbol changes',
    saveSymbolTitle: 'Save symbol and apply immediately',
    saveSymbolLabel: 'Save Symbol',

    rulesCollapseAria: 'Collapse general judgment rules',
    rulesExpandAria: 'Expand general judgment rules editor',
    rulesButtonTitle: 'Routing by annotation style, personal-note priority, and handwritten mark guidelines',
    rulesCollapseLabel: 'Hide Judgment Rules',
    rulesExpandLabel: 'Edit Judgment Rules',
    rulesTextareaAria: 'General judgment rules',
    restoreRulesAria: 'Restore default judgment rules',
    toastRulesRestored: 'Restored default judgment rules',
    saveRulesAria: 'Save judgment rules',
    saveRulesLabel: 'Save Rules',
    toastRulesSaved: 'Saved general judgment rules and applied immediately',

    modesDrawerCollapseAria: 'Collapse organize modes and prompt templates',
    modesDrawerExpandAria: 'Expand organize modes and prompt templates',
    modesDrawerTitle: 'Advanced: Organize Modes & Skill Prompt Templates',
    modesDrawerStats: '{count} templates · Variable injection & live Skill preview',
    addModeAria: 'Create new organize mode',
    addModeTitle: 'Create a custom organize mode and prompt template',
    addModeLabel: 'New Mode',
    skillPreviewCloseAria: 'Close live Skill preview',
    skillPreviewOpenAria: 'Preview live Skill',
    skillPreviewTitle: 'Inspect the compiled readingspace-note-organizer Skill generated from current symbols and modes',
    skillPreviewCloseLabel: 'Hide Skill Preview',
    skillPreviewOpenLabel: 'Preview Live Skill',

    addModeHeading: 'New Custom Organize Mode',
    fieldModeTitle: 'Mode Name',
    fieldModeTitlePlaceholder: 'e.g. Paper Methodology Deep Dive',
    fieldModeShortLabelHint: 'Short Label (compact)',
    fieldModeShortLabelPlaceholder: 'e.g. Methods',
    fieldModeDesc: 'One-Line Description',
    fieldModeDescPlaceholder: 'Short summary shown in menus and settings',
    fieldModeTemplateAdd: 'Prompt Template Body (supports dynamic variables)',
    cancelAddModeAria: 'Cancel new mode',
    saveNewModeAria: 'Save new mode',
    saveNewModeLabel: 'Save Mode',
    newModeDefaultTemplate:
      '# Custom Organize Mode\n\n{{scope_summary}}\n\n## Symbol Table\n{{symbol_table}}\n\n## Judgment Rules\n{{judgment_rules}}\n\n## Output & Confirmation\n{{visual_layout_guide}}\n{{output_preference}}',
    toastModeRequired: 'Please enter both mode name and template body',
    toastModeEditRequired: 'Mode name and template body cannot be empty',
    toastModeCreated: 'Added organize mode "{title}" and applied immediately',
    toastModeSaved: 'Saved organize mode "{title}" and applied immediately',
    toastModeDefaultSet: 'Set "{title}" as the default organize mode',
    toastModeRestored: 'Restored default template for "{title}"',
    toastModeDeleted: 'Deleted custom mode "{title}"',

    defaultBadge: 'Default',
    customizedBadge: 'Customized',
    customModeBadge: 'Custom Mode',
    setModeDefaultAria: 'Set "{title}" as default organize mode',
    setModeDefaultTitle: 'Use this mode by default when clicking Organize Notes',
    setModeDefaultLabel: 'Set Default',
    editModeAria: 'Edit template for "{title}"',
    editModeTitle: 'Expand and directly edit the Skill prompt template for this mode',
    collapseModeEditor: 'Hide Template',
    editModeLabel: 'Edit Template',
    restoreModeAria: 'Restore default template for "{title}"',
    restoreModeTitle: 'Reset this built-in mode back to its default prompt template',
    deleteModeAria: 'Delete custom mode {title}',
    deleteModeTitle: 'Delete this custom organize mode',
    fieldModeShortLabel: 'Short Label',
    insertVariablePrompt: 'Click to insert dynamic variable:',
    insertVariableAria: 'Insert variable {label}',
    fieldModeTemplateEdit: 'Skill Prompt Template',
    cancelEditModeAria: 'Cancel editing template',
    saveModeAria: 'Save template and apply',
    saveModeLabel: 'Save & Apply',
    skillPreviewPrefix: 'Live preview of ',
    skillPreviewSuffix: ' dynamically injected into the DSH model',

    envDrawerCollapseAria: 'Collapse cross-platform Vision & local OCR status',
    envDrawerExpandAria: 'Expand cross-platform Vision & local OCR status',
    envDrawerTitle: 'Cross-Platform Vision & Local OCR Environment',
    envSummaryReady: '{platform} · Local OCR ready',
    envSummaryFallback: '{platform} · Lossless text mode ready (optional local OCR)',
    envDetecting: 'Detecting local environment…',
    viewDetails: 'Details',
    envPlatformLine: 'Current OS: {platform} (Windows / macOS, Desktop / Web supported)',
    detectingShort: 'Detecting',
    recheckEnvAria: 'Re-check local OCR environment',
    recheckEnvTitle: 'Re-check local Tesseract and language pack availability',
    recheckingLabel: 'Checking…',
    recheckLabel: 'Re-check',
    toastEnvReady: 'Local OCR environment is ready',
    toastEnvChecked: 'Environment check complete',
    toastEnvFailed: 'Environment check failed',
    channelVisionTitle: 'Primary Channel (Recommended · Multimodal Vision Model)',
    channelVisionDesc:
      ': When your DSH session uses a Vision-capable model, it reads WeRead dual-page doodles and handwritten symbols directly.',
    channelOcrTitle: 'Offline Helper for Text-Only Models (Local OCR)',
    channelOcrPrefix: ': ',
    channelOcrDetecting: 'Checking local Tesseract and language packs…',
    channelFallbackTitle: 'Lossless Text Fallback',
    channelFallbackDesc:
      ': Without Vision or local OCR, text highlights and manual notes are still fully organized, with unparsed doodle counts clearly noted.',
    channelScanTitle: 'Paper Photo Pure-Pixel Dewarping (Optional)',
    channelScanPrefix: ': ',
    channelScanDetecting: 'Checking local scan-book-page / READINGSPACE_SCAN_SCRIPT…',
    copyInstallPromptAria: 'Copy AI self-guided local OCR install prompt',
    copyInstallPromptTitle:
      'Copy and paste into DSH chat so AI guides you through installing Tesseract & language packs for your OS (zero external URLs)',
    copyInstallPromptLabel: 'Copy Install Prompt',
    toastInstallPromptCopied: 'Copied install helper prompt — paste into DSH chat for step-by-step AI guidance',
    toastInstallPromptExpanded: 'Expanded install prompt so you can copy it manually',
    hideInstallPromptAria: 'Hide install helper prompt',
    previewInstallPromptAria: 'Preview install helper prompt',
    toggleInstallPromptTitle: 'Show or hide the install prompt text',
    hideInstallPromptLabel: 'Hide Prompt',
    viewInstallPromptLabel: 'View Prompt',
  },

  authCard: {
    toastSaved: 'Saved AI Note Organizer artifacts and card updates',
    sectionAria: 'AI Note Organizer · Preview & Save: {title}',
    collapseAria: 'Collapse organize preview',
    expandAria: 'Expand organize preview',
    tabsAria: 'AI Note Organizer preview sections',
    tabVisual: 'Note Board',
    tabDoc: 'Full Digest',
    tabCards: 'Card Governance ({count})',
    tabActions: 'Todos & Map ({count})',
    cleanSectionHeading: 'Noise Cards to Clean ({selected}/{total} selected · standalone library only)',
    enrichSectionHeading: 'Doodle Transcriptions & Tags to Enrich ({selected}/{total} selected)',
    enrichCommentPrefix: 'Added Note: {comment}',
    todosSectionHeading: 'Reading Todos to Create ({count})',
    syncMindMapPrefix: 'Sync Mind Map: ',
    targetVisual: 'Save to Visual Canvas (Note Board)',
    targetDocAttached: 'Attach to Book (Full Digest)',
    targetDocStandalone: 'Save Full Digest',
    targetTodos: 'Create Reading Todos ({count})',
    targetMindMap: 'Sync Mind Map',
    footerSummary: 'Atomic save on confirmation (Clean cards: {clean} · Enrich cards: {enrich})',
    confirmAria: 'Confirm and save AI Note Organizer results',
    confirmTitle: 'Save checked Note Board, Full Digest, and card governance changes to your library',
    confirmLabel: 'Confirm & Save',
    appliedHeading: 'AI Note Organizer Changes Saved',
    appliedCleaned: ' · Cleaned {count} noise',
    appliedEnriched: ' · Enriched {count} cards',
    appliedTodos: ' · Added {count} todos',
    openVisualAria: 'View Note Board',
    openVisualTitle: 'Open this Note Board in Visual Canvas',
    openVisualLabel: 'View Note Board',
    openDocAria: 'Read Full Digest',
    openDocTitle: 'Open this Full Digest in Immersive Reader',
    openDocLabel: 'Read Full Digest',
    openMindMapAria: 'View Mind Map',
    openMindMapTitle: 'Open the synced Mind Map',
    openMindMapLabel: 'View Map',
  },

  configCard: {
    toastSaved: 'Saved AI Note Organizer settings and applied immediately (no DSH restart needed)',
    sectionAria: 'AI Note Organizer Config Confirmation: {title}',
    collapseAria: 'Collapse config proposal',
    expandAria: 'Expand config proposal',
    diffHeading: 'Proposed Changes ({count})',
    snapshotSummary: 'Resulting Config: Default Mode "{mode}" · Board Layout "{layout}" · {count} symbols enabled',
    symbolTooltip: '{label}: {action}',
    footerHint: 'Confirming writes settings and refreshes the dynamic Skill immediately without restarting DSH',
    confirmAria: 'Confirm and apply AI Note Organizer config',
    confirmTitle: 'Save these settings and hot-reload immediately',
    confirmLabel: 'Confirm & Apply Now',
    appliedSummary: 'Saved & Active ({count} symbols enabled · tweak anytime in Settings)',
    openSettingsAria: 'Open AI Note Organizer Settings',
    openSettingsTitle: 'Go to Settings to review or fine-tune this configuration',
    openSettingsLabel: 'Open Settings',
  },
} as const satisfies ExactLocaleSchema<typeof zhOrganizer>
