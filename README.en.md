# ReadingSpace for DeepSeek Harness (`dsh-readingspace`)

[简体中文](./README.md) | English

**ReadingSpace** is an independent, native intelligent reading, reflection, and knowledge-creation workspace built for **DeepSeek Harness (`dsh`)** — unifying **Archive, Multi-Format Reader, Three-State Annotation Cards, Synapse Staging, MindMap, Audio Review, and Native Agent Tools** in one cohesive plugin (`v0.3.0`).

---

## Key Highlights

1. **Standalone-First & Clean by Default**
   - Uses its own dedicated local library (`~/.dsh/readingspace`) with zero external app scanning, zero background bridge ports, and zero mandatory API keys out of the box.
2. **Multi-Format Immersive Reader (Markdown / EPUB / PDF)**
   - Built-in readers for Markdown, EPUB (with chapter TOC navigation), and PDF (`pdf.js`), plus web article URL ingestion directly to your shelf.
   - **Three-State Annotation System**: distinguish core claims (**Highlight**), supporting evidence (**Underline**), and open questions (**Wavy**) with color coding, tags, and bidirectional jump-back to source locations.
3. **Flexible Workspace Modes & Native DSH Integration**
   - **Full-Screen Workbench**: complete ReadingSpace dock covering library, reader, cards, flash notes/todos, Synapse staging board, interactive MindMap canvas, audio review, and reading heatmap.
   - **Companion Sidebar & Floating Mini Dock**: dock beside DeepSeek conversations, reference cards/mindmaps inline via `@`, or open the **Quick Query Floating Window** streaming directly through DSH's native LLM runtime (zero extra API key required).
4. **Native Agent Tools & Bundled Skill**
   - Registers 7 `rs_*` tools (`rs_overview`, `rs_list_library`, `rs_import_url`, `rs_read_document`, `rs_search_knowledge`, `rs_save_card_or_note`, `rs_upsert_mindmap`) and the bundled `readingspace-companion` skill across `desktop`, `web`, `headless`, `sdk`, and `acp` profiles.
5. **Opt-In Ecosystem Connectors (Disabled by Default)**
   - **Obsidian Vault Connector**: optionally mount an existing vault or run one-way/two-way sync (with strict read-only safety boundaries on cleanup actions inside DSH).
   - **Local Bridge**: optionally receive pushes from ReadingSpace Web Extension or MarginNote 4.
   - **Audio / TTS**: neural and browser speech playback out of the box, plus optional external TTS provider configuration in Settings.

---

## Ask DSH for help

In a DSH conversation with the ReadingSpace tools enabled, ask “How do I import a local PDF in ReadingSpace?” DSH uses the guide in the installed package to find the steps and screenshots. [User guide (Chinese)](assets/user-guide/guide.zh-CN.md)

## Requirements

- **Node.js** `>= 20`
- **pnpm** (recommended)
- **DeepSeek Harness (`dsh`)** `>= 0.2.0-rc.1 < 0.3.0`

---

## Local Development & Installation

```bash
# 1. Install dependencies
pnpm install

# 2. Typecheck, test, and build (produces lib/ and copies pdf.js runtime assets)
pnpm run typecheck
pnpm test
pnpm run build

# 3. Pack and install into local DSH profiles (`desktop` & `web`)
pnpm run install:dsh
```

After `pnpm run install:dsh` finishes, restart or reload DeepSeek Harness to load the updated bundle.

To install into a specific profile or uninstall:

```bash
# Install into a single profile
node scripts/install-local.mjs desktop

# Uninstall from local profiles
node scripts/install-local.mjs --uninstall
```

---

## Project Structure

```text
├── src/
│   ├── core/          # Data models, standalone library store, EPUB parser, seed data, tests
│   ├── host/          # Cordis entry integration, RPC/SSE/raw routes, LLM query, TTS, rs_* tools
│   └── client/        # Workbench UI, Markdown/EPUB/PDF readers, MindMap canvas, DSH chat integration
├── assets/            # Bundled companion skill doc & icon (pdf.js assets are copied during build)
├── locale/            # Bilingual UI strings (en.json, zh.json)
├── scripts/           # Build (esbuild) and local DSH profile tarball installer
└── cordis.patch.yml   # DSH Cordis bundle patch manifest
```

---

## License (Source-Available)

Released under the [ReadingSpace Source-Available License](./LICENSE) © 2026 AwakerOTE — free for personal, educational, and non-commercial academic use and security review; commercial use, rebranding, and redistribution require prior written permission.
