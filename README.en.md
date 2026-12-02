<div align="center">
  <img src="icon.svg" width="72" height="72" alt="ReadingSpace Icon" />
  <h1>ReadingSpace for DeepSeek Harness</h1>
  <p><strong>A local-first deep reading, visual explanation, and knowledge synthesis workspace for DeepSeek Harness</strong></p>
  <p>
    <a href="https://github.com/Awaker-OTE/readingspace-dsh/releases"><img src="https://img.shields.io/badge/version-v0.5.0-1f4e3d?style=flat-square" alt="Version v0.5.0" /></a>
    <img src="https://img.shields.io/badge/DSH-%3E%3D0.2.0--rc.1-334155?style=flat-square" alt="DSH >= 0.2.0-rc.1" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-475569?style=flat-square" alt="Windows | macOS" />
    <img src="https://img.shields.io/badge/mode-Desktop%20%7C%20Web-475569?style=flat-square" alt="Desktop | Web" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-Source--Available-64748b?style=flat-square" alt="License" /></a>
  </p>
  <p>
    <a href="#install--quick-start">Install & Quick Start</a> ·
    <a href="#core-features">Core Features</a> ·
    <a href="#ecosystem--data-safety">Ecosystem & Safety</a> ·
    <a href="#illustrated-user-guide">Illustrated Guide</a> ·
    <a href="#chat-controls--agent-tools">Chat & Tools</a> ·
    <a href="#development">Development</a> ·
    <a href="README.md"><strong>简体中文</strong></a>
  </p>
</div>

<p align="center">
  <a href="assets/user-guide/images/highlight.png">
    <img src="assets/user-guide/images/highlight.png" alt="ReadingSpace immersive reader, three-state annotations, and nine-space navigation" width="100%" />
  </a>
</p>

ReadingSpace unifies document collection, immersive reading, three-state semantic annotations, staging notes, mind maps, visual canvas, audio playback, and **DSH conversations** inside one local-first workspace. Every excerpt, flashcard, and mind-map node retains an anchor back to its source passage so you can verify context in one click or bring it directly into chat.

---

## Workflow Overview

```mermaid
flowchart LR
  A["Collect Literature<br/>PDF · EPUB · MD · Web · WeRead"] --> B["Read & Annotate<br/>Claims · Evidence · Open Questions"]
  B --> C["Stage & Converse<br/>@ Mentions · Companion Sidebar · /rs Panels"]
  C --> D["Synthesize & Retain<br/>Mind Maps · Visual Canvas · SRS Flashcards"]
  D -. "Jump back to exact chapter & page" .-> B
```

- **Local-First Storage**: Your standalone knowledge library lives locally at `~/.dsh/readingspace` with original documents, Markdown notes, cards, and mind maps stored on disk.
- **Three Flexible Surfaces**: Switch seamlessly between the **Full-Screen Workbench**, the **Companion Sidebar** beside chat, and the dual-home **RS Quick Hub (Quick Tools / Staging Board / Visual Canvas) & Persistent Corner Mini Dock**.
- **Cross-Platform Parity**: Designed for **Windows and macOS**, supporting both **DSH Desktop** and **DSH Web**.

---

## Install & Quick Start

### 1. Install the Plugin

Download `dsh-readingspace-0.5.0.tgz` from [GitHub Releases](https://github.com/Awaker-OTE/readingspace-dsh/releases). The archive bundles the readers, chat panels, and illustrated guide:

- **DSH Desktop**: Open DSH → **Plugins** → **Add plugin** → paste the Release asset URL for `dsh-readingspace-0.5.0.tgz` (or select the downloaded `.tgz` file) → confirm and enable `ReadingSpace`.
- **DSH Web**: Install into the profile used by your Web host (`web` by default; replace with your custom profile name if applicable):

```bash
dsh plugin --profile web add https://github.com/Awaker-OTE/readingspace-dsh/releases/download/v0.5.0/dsh-readingspace-0.5.0.tgz
```

Refresh the page or restart DSH when prompted, verify `dsh-readingspace` is enabled under **Plugins**, and open ReadingSpace from the session header. You can also search for `ReadingSpace` in the `dshmarket` community market once listed. Verified on DSH `0.2.2-rc.5` (host compatibility range declared in [package.json](package.json)).

### 2. Get Started in 30 Seconds

1. **Open the Workbench or Companion Sidebar**: Click `ReadingSpace` in the top conversation bar to enter the full-screen workbench (or toggle the side-by-side companion sidebar), and use `RS Quick Hub` (`RS 快捷台`) for instant access to staging items, todos, and visual canvas charts.
2. **Act Directly from Chat**: Send `RS` (or type `/rs`) in a configured DSH chat to open the interactive action panel below the reply—import PDFs, search your library, pick recent excerpts, or schedule reading reminders. Type `@` in the composer to reference books, excerpts, or mind-map nodes.
3. **Ask DSH How Any Feature Works**: Ask *"How do I import a local PDF in ReadingSpace?"* or *"How do I sync WeRead?"* in chat—`rs_help` searches the bundled guide for your installed version and replies with step-by-step instructions and original screenshots.

---

## Core Features

### 1. Multi-Source Library & Three-State Immersive Reading

- **Flexible Ingestion & Dual-View Bookshelf**: Import local `PDF` (up to 128 MiB), `EPUB`, and `Markdown` files; clip clean articles and images from **web URLs, WeChat Official Accounts, and Xiaohongshu**; sync WeRead shelves via QR code (ordered naturally by chapter and in-chapter character offset); or draft standalone manuscripts. Browse literature in **Card View (Modern Gallery vs. Classic Vertical Progress Pillar)** or **High-Density List View** with 6-way sorting, inline reading-status switching (with WeRead remote status diff & restore), and metadata popovers.
- **Three-State Semantic Marks, Masonry Layout & Image Attachments**: Distinguish **Highlights (Core Claims)**, **Underlines (Supporting Evidence)**, and **Wavy Lines (Questions to Verify)** with an extensible 12-color semantic palette, click-to-reveal margin notes in the reader, **Grid vs. Compact Masonry** card layouts, multi-surface image upload/paste attachments, and automatic **in-book chapter-order sorting** when filtering a single book.
- **Reading Aids**: Capture **region excerpts** on scanned PDFs or figures, toggle one-click **AI bilingual view** on Markdown documents, and select any phrase for instant AI explanation, translation, dictionary lookup (Youdao / Bing), and pronunciation.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/import-web.png"><img src="assets/user-guide/images/import-web.png" alt="Library shelf and web article extraction" /></a>
      <br /><sub>Library management & web / WeChat / Xiaohongshu article extraction</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/pdf-region.png"><img src="assets/user-guide/images/pdf-region.png" alt="PDF reader and region excerpt capture" /></a>
      <br /><sub>PDF reading, page navigation, and region excerpt capture</sub>
    </td>
  </tr>
</table>

### 2. Deep DSH Chat Integration & `@` Context References

- **Side-by-Side Companion**: Browse source texts, annotations, staging items, and mind maps right next to an active DSH conversation, and type `@` to inject books, cards, or mind-map branches as grounded context.
- **Searchable In-Reply Action Catalog**: Send `RS` or `/rs` to access 20+ interactive panels across 7 categories—search literature, jump to PDF pages, jot quick notes, look up vocabulary, or review flashcards without leaving chat.
- **Turn Footer `RS` Menu, 3-Mode Mind Map Write-Back & Media Transfer**: Every assistant turn includes an `RS` menu to clip Q&A, stage items, authorize 3-mode mind-map write-back (append to chosen node / replace with 1-click Undo / save as new map), transfer inline images or visual charts to any space or mind-map node, read aloud, or package multi-turn exchanges into your library.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/companion.png"><img src="assets/user-guide/images/companion.png" alt="ReadingSpace companion sidebar beside DSH chat" /></a>
      <br /><sub>Side-by-side DSH conversation and ReadingSpace companion sidebar</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/chat-catalog-overview.png"><img src="assets/user-guide/images/chat-catalog-overview.png" alt="Searchable action catalog below a DSH reply" /></a>
      <br /><sub>Searchable full feature catalog embedded below a reply</sub>
    </td>
  </tr>
</table>

### 3. Visual Replies & Dedicated Visual Canvas Library

- **On-Demand or Per-Turn Diagrams**: When breaking down architectures, workflows, comparisons, or timelines, the model can invoke `rs_show_widget` to render theme-adaptive interactive SVG / HTML diagram cards.
- **Four Instant Placement Surfaces**: Route visual replies to the **Reply Tail (default)**, **Inside the ReadingSpace Reply Panel**, the **Dedicated Right-Sidebar "Visual Canvas" Tab**, or the **Top "RS Quick Hub"**—switching placement migrates current and historical charts immediately, with optional auto-open toggles.
- **Current Chat, All History & Starred Library**. Visual Canvas supports configurable history archiving, starring from the zoom preview, and clearing unstarred history. Deletions persist across backup restores. Import `.svg` or `.html` files or paste code for a live, isolated preview.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/visual-reply-inline.png"><img src="assets/user-guide/images/visual-reply-inline.png" alt="Inline visual reply diagram card" /></a>
      <br /><sub>Theme-adaptive visual reply diagram below an assistant turn</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/visual-charts-sidebar.png"><img src="assets/user-guide/images/visual-charts-sidebar.png" alt="Visual Canvas right-sidebar tab and saved library" /></a>
      <br /><sub>Dedicated "Visual Canvas" right-sidebar tab and saved library</sub>
    </td>
  </tr>
</table>

### 4. Mind Map Canvas & Bidirectional AI Synthesis

- **Flexible Layouts & 5 Card Styles**: Organize ideas with balanced, right-logic, or left-tree layouts, 3 connector styles, floating topics, cross-links, group frames, and 5 node styles (Classic Accent, Minimal Line, Soft Pill, Academic Outline, Compact). Nodes link directly to source excerpt popovers.
- **AI Extraction, Dual-Row Node Toolbar & Authorized Write-Back**: Click any mind-map node for an instant dual-row floating toolbar (explain, translate, dictionary, syntax, stage, quote, speak, attach/paste images, and cross-space transfer); extract mind maps from books or highlights, collaborate in DSH, and authorize 1-click write-back without copy-paste. Export to `SVG`, `PNG`, `Markdown`, or `Mermaid`.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/mind-edit.png"><img src="assets/user-guide/images/mind-edit.png" alt="Mind map canvas with linked source excerpts" /></a>
      <br /><sub>Mind map canvas with linked source excerpt popovers</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/mind-derive.png"><img src="assets/user-guide/images/mind-derive.png" alt="AI mind map extraction from literature and highlights" /></a>
      <br /><sub>One-click AI mind map extraction from full texts or highlights</sub>
    </td>
  </tr>
</table>

### 5. Quick Notes, Reading Todos, Staging Board & SRS Flashcards

- **Fleeting Notes & Reading Todos**: Capture quick insights or schedule reading tasks with reminders, recurrence rules, priorities, linked books, and `.ics` calendar export.
- **Staging Board**: Collect excerpts across books, pin and reorder items, merge fragments with a custom prompt, and insert the assembled brief straight into the DSH composer—or convert items into notes and todos.
- **SRS Vocabulary & Concept Flashcards**: Turn word lookups or highlight cards into spaced-repetition flashcards with three self-test modes (Term → Meaning, Context Cloze, Audio Recall).

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/synapse.png"><img src="assets/user-guide/images/synapse.png" alt="Reading todos and staging board" /></a>
      <br /><sub>Reading todos alongside the staging board</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/flash-review.png"><img src="assets/user-guide/images/flash-review.png" alt="Spaced-repetition flashcard review" /></a>
      <br /><sub>Multi-mode SRS flashcard self-testing and proficiency grading</sub>
    </td>
  </tr>
</table>

### 6. Modular Home Dashboard, Multi-Engine TTS & Custom Themes

- **12 Customizable Home Widgets**: Track library metrics, Pomodoro focus sessions (with a detachable mini timer), daily reading goals, random card rediscovery, recent books, and activity heatmaps with drag reorder and `S / M / L` sizing.
- **Audio Playback Queue**: Listen to chapters, replies, or highlight playlists with offline System Speech, natural Edge TTS voices, or cloud AI TTS APIs.
- **Dual-Layer Theme System**: Mix and match **3 distinct UI skins** with **7 color palettes**, light/dark/system modes, global `Lucide` vs. `Emoji` icon styles (zero hardcoded mixed emojis), and three button display modes (Icon + Text / Icon Only / Text Only).

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/workbench.png"><img src="assets/user-guide/images/workbench.png" alt="Full-screen workbench home dashboard" /></a>
      <br /><sub>Full-screen workbench overview with 12 modular widgets</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/appearance.png"><img src="assets/user-guide/images/appearance.png" alt="UI skins, color palettes, and button display modes" /></a>
      <br /><sub>3 UI skins × 7 color palettes and tri-mode button customization</sub>
    </td>
  </tr>
</table>

---

## Ecosystem & Data Safety

ReadingSpace works offline out of the box. Every external integration is opt-in:

| Integration | Capabilities | Platform & Safety Notes |
| --- | --- | --- |
| **WeRead Sync** | Manage QR sign-in and session renewal from Ecosystem Connectors. Sync highlights, Doodle snapshots, thoughts, and reading progress for selected books or an entire shelf. Review deletions from complete snapshots or import TXT, HTML, and Markdown exports. | Local edits and deletions persist across syncs. Each thought can be compared with its remote version. Book data is isolated by account and sync honors server cooldowns. Stop the current batch, review its timestamp and result, or resume the remaining books. |
| **Obsidian Connector** | Supports **Mode A (direct vault mount)** and **Mode B (standalone DSH library with on-demand import / export / two-way merge)**. | **Strict Safety Boundary**: Cleanup, purge, and delete actions inside ReadingSpace operate strictly on `~/.dsh/readingspace` and never delete or overwrite files inside an external `.obsidian` vault. |
| **TickTick / Dida365** | Connects to `dida365.com` or `ticktick.com` via official OpenAPI for two-way reading todo and completion sync. | Fine-grained toggles for auto-push on creation, completion reconciliation, and deletion sync. |
| **Browser Extension & MarginNote 4** | Runs an authenticated local bridge on `127.0.0.1:27124` to receive web clips and MarginNote 4 excerpts. | Requires loopback reachability from the sender (supported on Desktop and local Web hosts). |
| **Edge TTS Companion** | Keyless high-naturalness neural voices with preview and queue playback. | Supported on Windows / macOS Desktop and local Web hosts (remote Web hosts can use System Speech or Cloud TTS APIs). |
| **Full ZIP Backup & Restore** | Exports a complete `.zip` archive containing original books, cards, notes, mind maps, saved visual charts, and settings. | Supports non-destructive **Incremental Merge Restore** and **Full Overwrite Restore**. |

---

## Illustrated User Guide

The bundled Chinese guide **[guide.zh-CN.md](assets/user-guide/guide.zh-CN.md)** documents **60+ workflows across 12 sections**, each with exact navigation paths (`Entry → Action → Expected Result`) and native `2x` screenshots:

| Section | Covered Workflows |
| --- | --- |
| **[1. Ask & Feedback in DSH](assets/user-guide/guide.zh-CN.md#在-dsh-提问与反馈)** | Chat integration toggles, visual reply modes & placements, prompt directory, `/rs` slash menu, `RS` aliases, asking `rs_help`, and bug report drafts |
| **[2. Workbench & Home](assets/user-guide/guide.zh-CN.md#工作台与主页)** | Full-screen vs. companion sidebar, `RS Quick Hub`, floating quick-query & mini Pomodoro windows, 12 home widgets, focus logs, and daily goals |
| **[3. Import & Manage Literature](assets/user-guide/guide.zh-CN.md#导入与管理藏书文献)** | Local PDF / EPUB / MD import, web / WeChat / Xiaohongshu clipping, manuscripts, WeRead text & QR sync, tag filtering, and batch management |
| **[4. Immersive Reading & Annotations](assets/user-guide/guide.zh-CN.md#沉浸阅读与批注)** | Three-state annotations, MarginNote-style continuous excerpt-to-mindmap mode (follow selected card / auto TOC chapter tree / merge into card), bidirectional margin notes, AI bilingual Markdown, EPUB chapters, and PDF region capture |
| **[5. Quick AI, Cards & Flashcards](assets/user-guide/guide.zh-CN.md#ai-速查卡片与闪卡)** | Selection toolbar & model routing, instant AI explain/translate, online dictionaries, card batch editing, and SRS flashcard creation & review |
| **[6. Notes, Todos & Staging Board](assets/user-guide/guide.zh-CN.md#闪念待办与速记板)** | Fleeting notes, recurring reading reminders, `.ics` export, staging board ordering/merging into chat, and note/todo conversions |
| **[7. Mind Maps](assets/user-guide/guide.zh-CN.md#思维导图)** | Mind map gallery & batch actions, canvas editing & 5 card styles, AI extraction from books/highlights, chat write-back, and multi-format export |
| **[8. Visual Canvas](assets/user-guide/guide.zh-CN.md#可视画布)** | Searching saved visual charts, category filters, full-screen zoom, batch staging, and SVG export |
| **[9. Audio Playback](assets/user-guide/guide.zh-CN.md#音频朗读)** | Selection & full-book playback, queue management, continuous play, and switching between System Speech, Edge TTS, and Cloud TTS |
| **[10. DSH Chat Actions](assets/user-guide/guide.zh-CN.md#dsh-对话联动)** | `@` context mentions, multi-turn Q&A export, and in-reply panels for PDF import, excerpt picking, reminders, search, dictionary, flashcards, and mind maps |
| **[11. Search, Storage & Backup](assets/user-guide/guide.zh-CN.md#搜索存储和备份)** | Global cross-space search, library storage metrics, full `.zip` backup export, and merge/overwrite restore |
| **[12. Settings & Connectors](assets/user-guide/guide.zh-CN.md#设置与连接)** | UI skins & color palettes, navigation & highlight palette customization, AI model routing, and Obsidian / Local Bridge / TickTick setup |

---

## Chat Controls & Agent Tools

Under **Settings & Connectors → AI Models and Prompts → DSH Chat Integration**, every chat feature can be toggled independently:

- **Chat Aliases**: Enable or customize `RS` and `#rs` shorthand triggers.
- **`/rs` Slash Command**: Show or hide `/rs` in DSH's native command menu.
- **In-Reply Action Panels**: Hide interactive panels below replies while keeping `/rs` text prompts available.
- **Allow AI Tool Access**: Gate whether models can invoke `rs_*` library tools during turns.
- **Visual Replies & Charts**: Choose `Off`, `On Demand` (default), or `Every Turn`, and switch across four display surfaces. Rendering a chart consumes roughly `600–2,500` additional output tokens per diagram (`0` extra tokens when set to `Off`).

<details>
<summary><strong>View all 11 <code>rs_*</code> native agent tools</strong></summary>

<br />

| Tool | Purpose |
| --- | --- |
| `rs_help` | Searches the bundled user guide for exact steps, prerequisites, and original screenshot links. |
| `rs_prepare_action` | Opens forms for PDF import, excerpt selection, or reading reminders. Selected excerpts can open their source, go to the staging board, or form a mind map. |
| `rs_show_widget` | Renders theme-adaptive SVG / HTML visual reply diagrams and routes them to the selected display surface. |
| `rs_propose_mindmap` | Renders an inline 3-mode Mind Map write-back authorization card (append to target node, replace map with 1-click Undo, or save as new map). |
| `rs_overview` | Reads library summary metrics (reading status counts, annotations, notes/todos, mind maps, and recent activity). |
| `rs_list_library` | Lists books, articles, and Markdown documents filtered by reading status or keyword. |
| `rs_read_document` | Reads source passages by document ID, EPUB chapter index, or PDF page range for grounded analysis. |
| `rs_search_knowledge` | Performs cross-space search across books, full texts, highlights, notes/todos, staging items, mind maps, and visual charts. |
| `rs_import_url` | Fetches a web URL, extracts clean Markdown content, and saves it to the library shelf. |
| `rs_save_card_or_note` | Saves highlights, comments, fleeting notes, reading todos, or Markdown manuscripts to the local library. |
| `rs_upsert_mindmap` | Creates or updates structured mind maps with optional document links and group frames. |

See [`src/host/tools.ts`](src/host/tools.ts) for full schemas and [`assets/readingspace-companion.md`](assets/readingspace-companion.md) for the bundled companion skill.

</details>

---

## Development

### Project Architecture

- [`src/core/`](src/core/): Data models, standalone library store (`~/.dsh/readingspace`), EPUB parser, visual widget sanitizer, seed content, and unit tests.
- [`src/host/`](src/host/): Cordis lifecycle ([`src/index.ts`](src/index.ts)), same-origin RPC & binary/SSE routes, native DSH LLM runtime, web article extractor, WeRead / Obsidian / TickTick sync services, Edge & Cloud TTS, and `rs_*` tools.
- [`src/client/`](src/client/): React workbench & companion sidebar UI, Markdown / EPUB / PDF readers, three-state annotation & SRS flashcard views, staging board, MindMap canvas, Visual Canvas library, and DSH chat integration.

### Verification & Local Install

Requires `pnpm` and a Node.js version supporting `--experimental-strip-types` (`>= 20`, `>= 22.6` recommended):

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run build
```

Install your local build into both DSH `desktop` and `web` profiles:

```bash
pnpm run install:dsh
# Single profile: node scripts/install-local.mjs desktop
# Uninstall:      node scripts/install-local.mjs --uninstall
```

---

## Feedback & License

- **Issues & Feedback**: Report bugs or feature requests in [GitHub Issues](https://github.com/Awaker-OTE/readingspace-dsh/issues) with your plugin version, OS, DSH Desktop/Web host, reproduction steps, and redacted screenshots.
- **License**: [ReadingSpace Source-Available License](LICENSE) · © 2026 AwakerOTE
