# ReadingSpace DSH User Guide

Applies to the ReadingSpace version bundled with this guide. Find an entry point by task and follow the arrow path step by step. Screenshots use isolated demo data; entries using a mock model or simulated service are noted. You can also ask DSH by feature name to retrieve full-resolution screenshots.

## Asking DSH & Reporting Feedback

### Toggle DSH Chat Integration
[rs-help-keywords]: # "DSH Chat Integration | disable chat aliases | disable /rs | hide action panels | disable AI tools | model tool toggle | visual reply settings | auto-open sidebar | auto-open Quick Hub | auto-save chat charts | visual tokens | token usage | token cost"

"Settings & Connectors" → "AI Models & Prompts" → "DSH Chat Integration" → Toggle the desired switches or "Visual Replies & Charts" options → Return to chat to verify.

All four core switches and "Auto-save chat charts to history" are enabled by default. Visual replies default to "On Demand" displayed at "End of Chat Reply". Changes save automatically.

| Switch / Option | Behavior & Effect When Off |
| --- | --- |
| Recognize chat aliases | When off, `RS`, `#rs`, and custom aliases are treated as plain text. |
| Show `/rs` slash command | When off, `/rs` is hidden from the native DSH command menu. |
| Show in-reply action panels | When off, current and past action cards are hidden. `/rs` still offers usable text prompts, and models can return text answers via permitted query tools. |
| Allow AI to call ReadingSpace tools | When off, subsequent model steps stop using library `rs_*` tools. You can still operate manually in open panels or the workbench. |
| Visual reply generation | Choose "Off / On Demand / Every Turn". Drawing a chart uses roughly 600–2,500 extra output tokens per chart (non-chart turns add only ~950 input tokens, mostly prefix-cached). Setting "Off" disables `rs_show_widget` with 0 extra token cost. |
| Primary placement & auto-open | Instantly switch between "End of Chat Reply / Inside ReadingSpace Panel / Right Sidebar 'Visual Canvas' Tab / Top Bar 'RS Quick Hub'", and independently toggle auto-opening the right sidebar, auto-opening RS Quick Hub, and showing historical charts. |
| Auto-save chat charts to history | Enabled by default; every generated chart is archived to "Visual Canvas → All History" and persists across threads. Click "View All History Charts" beside it to inspect directly. When off, charts stay only in current session memory unless starred. |

[![DSH Chat Integration switches and Visual Replies configuration](images/chat-integration-settings.png)](images/chat-integration-settings.png)
[![Selecting text prompts from /rs after hiding in-reply action panels](images/chat-integration-prompts-only.png)](images/chat-integration-prompts-only.png)

### View & Switch Visual Replies in Chat
[rs-help-keywords]: # "Visual Reply | Visual Canvas | chat charts | chart card | Open Sidebar | right sidebar Visual Canvas | Go to Chat | zoom chart | export chart | export SVG | delete chat chart | rs_show_widget"

Ask DSH for a concept breakdown, workflow architecture, or comparison → View the "Visual Reply" chart card at the end of the reply → Click "Star chart", "Open Sidebar", "Zoom", "Export", "Add to Staging", or "Delete".

Right sidebar "Visual Canvas" tab → Switch between "Current Chat", "All History", or "Starred" → Click "Go to Chat" to jump back to the originating thread. Toggle starring directly in the zoomed preview header; clicking "Delete" writes a local tombstone so the chart will not reappear when reopening the chat.

Screenshots use a local mock model calling `rs_show_widget` to generate demo charts.

[![Visual Reply chart card at the end of a chat reply](images/visual-reply-inline.png)](images/visual-reply-inline.png)
[![Side-by-side chart review in the dedicated right-sidebar Visual Canvas tab](images/visual-charts-sidebar.png)](images/visual-charts-sidebar.png)

### Collapse or Expand ReadingSpace Cards in Replies
[rs-help-keywords]: # "collapse action card | expand action card | fold reply panel | single card | collapse chat panel"

End of reply → Click "Collapse" in the card header → Click "Expand" whenever needed → Continue filling forms or viewing results. Each card is controlled independently.

[![Collapsed card retaining its title bar and Expand button](images/chat-integration-collapsed.png)](images/chat-integration-collapsed.png)

### Chat Prompt Directory
[rs-help-keywords]: # "Chat Prompt Directory | prompts | chat examples | copyable prompts | sample prompts | edit prompt | enable prompt | Restore Default Prompts"

"Settings & Connectors" → "AI Models & Prompts" → "Chat Prompt Directory" → Check "Enable" or edit entries → "Save Chat Prompts".

You can add, delete, or copy entries. "Restore Default Prompts" keeps your custom entries and takes effect once saved.

In a reply's "ReadingSpace Actions" → "Prompts" → Pick an enabled prompt → Review the input box → Send.

[![Enabling, editing, or copying chat prompts in Settings](images/chat-prompt-settings.png)](images/chat-prompt-settings.png)
[![Expanding the prompt directory inside a reply](images/chat-operation-prompts.png)](images/chat-operation-prompts.png)

You can also copy a prompt by task from the table below → Replace the sample book title or keyword → Send to DSH.

| Task | Copyable Prompt |
| --- | --- |
| Open PDF Import Panel | Please open the ReadingSpace PDF import panel at the end of your reply so I can pick a PDF, confirm the title and tags, and import it. |
| Select Excerpts for Staging | Please open the ReadingSpace recent excerpts selection panel showing original quotes and sources so I can choose which ones to add to Staging. |
| Set Reading Reminder | Please open the ReadingSpace reading reminder panel. Remind me in 15 minutes to read Chapter 2 of "<Book Title>", and let me pick in the panel if multiple books match. |
| Search Library | Please search ReadingSpace for documents whose titles contain "<Keyword>" and list their titles and reading status. |
| Look Up Guide Steps | How do I import a local PDF in ReadingSpace? Please provide steps and screenshots. |
| Reading & Review Summary | Please check ReadingSpace for unread documents and due flashcards and summarize pending counts. List up to three unread documents first, and guide me to "Highlight Cards → Vocabulary" if flashcards are due. |
| Format Feedback | Please organize the ReadingSpace issue I just described into a reproducible report including steps, actual result, and expected result. |

[![Viewing the ReadingSpace Chat Prompt Directory in DSH](images/chat-prompt-directory.png)](images/chat-prompt-directory.png)

### Open the Operation Menu with /rs
[rs-help-keywords]: # "/rs | rs command | slash menu | chat command | Open Operation Menu | default operation menu"

Type `/rs` in the DSH input box → "ReadingSpace" → "Open Operation Menu" → Send → Choose an action at the end of the reply.

You can also select an enabled prompt directly → Review the input box → Send.

[![Choosing Open Operation Menu from the native DSH command menu](images/chat-shortcut-command.png)](images/chat-shortcut-command.png)

### Use & Customize Chat Aliases
[rs-help-keywords]: # "Chat Aliases | alias | #rs | custom alias | Reset Default Aliases"

Send `RS`, `rs`, or `#rs` by itself → Pick an action under "ReadingSpace Actions" at the end of the reply. You can also send `#rs import PDF` directly to open a single-action form.

Sending chat aliases requires an available model in the current session.

"Settings & Connectors" → "Appearance & Nav" → "Chat Aliases" → Edit one alias per line → "Save Aliases". Click "Reset Default Aliases" before saving if you want to restore defaults.

[![Sending RS and picking an action at the end of the reply using a local mock model](images/chat-shortcut-menu.png)](images/chat-shortcut-menu.png)
[![Editing or resetting Chat Aliases under Appearance & Nav](images/chat-shortcut-aliases.png)](images/chat-shortcut-aliases.png)

### Ask DSH How to Use ReadingSpace
[rs-help-keywords]: # "User Guide | manual | how to use | ask DSH | help Q&A | rs_help | readingspace companion"

Open DSH chat → Type "How do I import a local PDF in ReadingSpace?" → Follow the UI path in the response.

Requires ReadingSpace tools enabled and an available model. You can also specify "Please check the ReadingSpace user guide". The screenshot uses a local mock model invoking the real guide tool.

[![DSH chat returning step-by-step instructions from the user guide](images/ask-dsh.png)](images/ask-dsh.png)

### Draft an Issue Report with DSH
[rs-help-keywords]: # "feedback | issue report | bug report | error | action failed | reproduce | bug"

Describe the steps you took and the actual result in DSH → Ask it to format a ReadingSpace issue report → Fill in the version, client platform, screenshot, or error message.

[![Issue report draft demonstrated with a local mock model](images/report.png)](images/report.png)

## Workbench & Home Overview

### Open the Full Workspace & Companion Sidebar
[rs-help-keywords]: # "workbench | Full Workspace | Companion Sidebar | sidebar | ReadingSpace"

DSH → "ReadingSpace" → Click "Switch to Companion Sidebar" in the workbench header → Read materials side by side with chat. Click the same button again to switch back to Full Workspace.

[![Workbench navigation and Home Overview](images/workbench.png)](images/workbench.png)
[![Companion Sidebar alongside DSH chat](images/companion.png)](images/companion.png)

### Move the Workbench & Use Floating Mini Windows
[rs-help-keywords]: # "floating window | mini dock | corner capsule | drag window | maximize | resize"

Select text in the reader → "Explain" → Drag the popup title bar to move or drag corners/edges to resize → Collapse and reopen from the dock tray.

The floating timer opens from the Overview Pomodoro Timer. Dragging or double-clicking empty space in the workbench header moves or maximizes the host window (Desktop only).

[![Staging Board, audio queue, floating timer, and Quick Hub open in a chat session](images/mini-window.png)](images/mini-window.png)
[![Floating windows wrapping cleanly on narrow screens with dedicated timer space](images/mini-window-narrow.png)](images/mini-window-narrow.png)
[![Quick AI lookup popup inside the reader](images/quick-ai.png)](images/quick-ai.png)

### Use RS Quick Hub
[rs-help-keywords]: # "RS Quick Hub | chat top bar shortcut | floating timer | quick hub | Quick Hub Staging Board | Quick Hub Visual Canvas | pin Quick Hub"

DSH chat top bar → "RS Quick Hub" → Switch across the three tabs "Quick Tools / Staging Board / Visual Canvas" to operate the Pomodoro Timer, quick Sparks, Staging Board, or current-chat charts directly → Click "Pin" to keep it open when clicking outside.

[![Three-tab RS Quick Hub opened from the chat top bar](images/quick-hub.png)](images/quick-hub.png)
[![Switching RS Quick Hub to Visual Canvas and pinning it open](images/visual-charts-quick-hub.png)](images/visual-charts-quick-hub.png)

### Dock Tools from RS Quick Hub & Use the Persistent Dock Corner
[rs-help-keywords]: # "Dock Corner | persistent dock | dock from Quick Hub | dock Staging Board | dock Visual Canvas | dock Quick Tools | switch corner | floating dock"

DSH chat top bar → "RS Quick Hub" → Select any of "Quick Tools / Staging Board / Visual Canvas" and click "Dock" in the top-right corner to move it into a standalone corner mini window; or click the persistent "Dock" corner capsule directly → Launch any of 7 dockable modules in one click and switch screen corners.

You can configure whether the "Dock" capsule stays visible after closing all mini windows under "Settings & Connectors → Appearance & Nav".

[![RS Quick Hub dock action and persistent Dock corner module menu](images/quick-hub-dock-corner.png)](images/quick-hub-dock-corner.png)

### Customize Overview Widgets
[rs-help-keywords]: # "Edit Widgets | Widgets gallery | home layout | widget size | reset widgets"

"Overview" → "Edit Widgets" → Drag to reorder, switch S / M / L sizes, or open "Widgets" gallery → "Done".

[![Customizing widgets on the Overview home page](images/widgets.png)](images/widgets.png)

### Start the Pomodoro Timer & View Focus History
[rs-help-keywords]: # "Pomodoro Timer | focus | short break | long break | Pomodoro Focus Log | pomodoro"

"Overview" → "Pomodoro Timer" → Choose Focus, Short Break, or Long Break → Start → Check the completed session in "Pomodoro Focus Log".

Export Markdown from the focus log whenever you need a summary.

[![Pomodoro Timer and Focus Log widget](images/pomodoro.png)](images/pomodoro.png)

In a reply's "All Features" → "Pomodoro Timer" → Start or pause. Open "Focus History" to view completed sessions.

[![Starting or pausing the Pomodoro Timer directly from a reply](images/chat-catalog-focus.png)](images/chat-catalog-focus.png)

### Set Reading Goals, Check-Ins & Activity Heatmap
[rs-help-keywords]: # "reading goal | daily reading | check-in | heatmap | Reading & Thinking Rhythm | Reset Stats | clear check-in"

"Overview" → "Daily Reading Goals & Check-In" → Set your daily target → "Check in for today". Click again to undo.

"Reading & Thinking Rhythm" → Inspect daily dates and activity counts → Switch color palettes as needed.

"Global Search" → "Reset Stats" → "Confirm Reset" → Clears daily duration, check-ins, and active days in the standalone space (optionally also clears Pomodoro focus history).

[![Daily Reading Goals and check-in result](images/goals.png)](images/goals.png)

In a reply's "All Features" → "Reading Goals & Check-in" → Adjust your goal or complete today's check-in.

[![Viewing reading goals and check-in status inside a reply](images/chat-catalog-goals.png)](images/chat-catalog-goals.png)

### Review Daily Cards
[rs-help-keywords]: # "Daily Stroll | Card Review | random excerpt | append reflection"

"Overview" → "Daily Stroll · Card Review" → Shuffle to another random card → Jump back to the source, append a reflection, or send to chat as needed.

[![Highlight card actions inside Daily Stroll](images/daily-card.png)](images/daily-card.png)

## Importing & Managing Library

### Import Local Files
[rs-help-keywords]: # "import local | import PDF | import EPUB | import Markdown | upload file | TXT | HTML | import file | import a local PDF"

"Library" → "Import PDF / EPUB / MD" → Choose file(s) → Open the newly imported document from your Library shelf.

[![Opening a sample document from Library after local import](images/import-local.png)](images/import-local.png)

In a reply's "All Features" → "Import Local File" → Choose file → "Import File" → "Open Reader".

[![Selecting a local file in a reply and confirming it is saved in Library](images/chat-catalog-local.png)](images/chat-catalog-local.png)

### Clip Web Pages or Paste from Clipboard
[rs-help-keywords]: # "Clip Web URL | clip a web page | clip web page | save web page | web clip | WeChat Official Accounts | Xiaohongshu | RedNote | Paste Body Instead | import url"

"Library" → "Clip Web URL" → Paste a URL or a Xiaohongshu (RedNote) share snippet containing a link → Fetch and open the extracted article.

If a page requires login, copy the visible article text → "Paste Body Instead" → Check the title → "Save & Open Reader".

[![Clip Web URL and Paste Body entry points](images/import-web.png)](images/import-web.png)
[![Reviewing the fetched web article body](images/import-web-result.png)](images/import-web-result.png)
[![Sample article saved via Paste Body](images/clipboard.png)](images/clipboard.png)

In a reply's "All Features" → "Save Web Page" → Enter URL → "Fetch & Save" → Check the newly added document.

[![Clipping a web page from a reply and opening the new document](images/chat-catalog-web.png)](images/chat-catalog-web.png)

### Import Exported WeRead Notes
[rs-help-keywords]: # "WeRead text | WeRead notes | exported reading notes | paste notes | upload WeRead file"

"Library" → "Import & New" → "Import WeRead" → "Paste / Upload" → Paste exported notes or upload the file → "Import book and highlight cards".

[![WeRead text import preview](images/weread-text.png)](images/weread-text.png)

In a reply's "All Features" → "Import WeRead Notes" → Opens the text import view.

### Connect WeRead via QR Code
[rs-help-keywords]: # "WeRead QR | QR Sync | WeRead login | scan QR | session expired | Verify & Renew"

"Library" → "Import & New" → "Import WeRead" → "QR Sync" → "Get WeChat QR Code" → Scan with WeChat → Confirm your WeRead bookshelf appears.

Click "Connector Settings" to jump to Connectors for centralized authorization and renewal. If a session expires, try "Verify & Renew" first, and re-scan only if credentials have fully expired. The screenshot shows the entry UI; live account scanning requires a real WeRead account.

[![WeRead QR login entry screen](images/weread-login.png)](images/weread-login.png)

In a reply's "All Features" → "WeRead QR Login & Sync" → Opens the QR login and sync screen.

### Incremental Sync or Full Re-sync from WeRead
[rs-help-keywords]: # "WeRead | WeRead incremental sync | sync WeRead | WeRead highlights | Incremental Sync | Full Re-sync | bookshelf sync | restore deleted | WeRead sync"

"Library" → "Import & New" → "Import WeRead" → "QR Sync" → Optionally check specific books → Click "Incremental Sync" ("Incremental Sync All" or "Incremental Sync" for selected books) → Review progress and any failed items.

"Full Re-sync" re-fetches remote notes (including highlights, sketch-mode page snapshots, and personal thoughts) for selected books or the whole shelf while protecting local notes and locally edited thoughts. Remote highlights you manually deleted locally will not come back by default; check "Also restore remote highlights, sketches, and thoughts previously deleted locally" to pull them back.

[![Incremental sync for checked books on a simulated bookshelf](images/weread-sync.png)](images/weread-sync.png)
[![Full Re-sync confirmation and option to restore locally deleted items](images/weread-cover.png)](images/weread-cover.png)

### Stop WeRead Sync & Resume Remaining Books
[rs-help-keywords]: # "stop WeRead sync | Stop sync | cancel sync | Resume Remaining Books | checkpoint resume | last sync time | Sync Stopped"

"Library" → "Import & New" → "Import WeRead" → Click "Stop sync" while syncing → Wait for "Sync Stopped" → Inspect the last sync time, status, completed count, and failure details.

The book currently being written finishes safely before stopping. The record remains visible the next time you open the panel, and clicking "Resume Remaining Books" processes only books that have not succeeded yet. Any enabled scheduled sync continues as configured. Follow the panel's cooldown timer if the server rate-limits requests. Screenshots use an isolated bookshelf and mock API.

[![Checking last sync time and completed books after stopping a batch](images/weread-stop.png)](images/weread-stop.png)
[![Completed state after resuming remaining books](images/weread-resume.png)](images/weread-resume.png)

### Handle WeRead Remote Deletions & Rate-Limit Warnings
[rs-help-keywords]: # "WeRead remote delete | Remote-delete policy | remote-deleted | WeRead delete sync | rate limit guard | anti-ban warning | WeRead remote delete"

"Library" → "Import & New" → "Import WeRead" → "Sync Policy & Tags" → Under "Remote-delete policy", choose "Ask every time (default)", "Keep card & tag remote-deleted", or "Auto-delete (protect locally edited cards)" → Run a sync after deleting highlights or sketches on WeRead → On the pending confirmation bar, click "Delete Locally" or "Keep & Tag Remote-Deleted".

Both Incremental Sync and Full Re-sync follow this policy, reconciling only after fetching both highlights and thoughts completely. Cards containing local notes, custom tags, local styling, Mind Map links, todos, or flashcards are automatically preserved with the remote-deleted tag. Frequent manual syncs or large Full Re-syncs display a local request-volume warning; when the server rejects requests, the panel displays the cooldown deadline after which you can manually re-check. Screenshot uses a mock API to verify the interaction.

[![Pending remote-deletion confirmation bar and high-frequency request rate guard notice](images/weread-remote-delete-guard.png)](images/weread-remote-delete-guard.png)

### Sync & View WeRead Sketch Notes
[rs-help-keywords]: # "WeRead sketch | WeRead doodle | sketch mode | handwritten notes | sketch image | page sketch | full image | Locate Source"

"Library" → "Import & New" → "Import WeRead" → "QR Sync" → "Incremental Sync" → "Highlight Cards" → Filter by WeRead source or the Sketch Note tag → Click a card's image to view the original resolution, or click "Expand" next to the body text.

Supports handwritten page snapshots from WeRead's sketch mode (including illustrated pages and cross-page handwriting), automatically cached in the DSH standalone library and embedded into the document body. Click "Locate Source" in the image lightbox to jump straight into the reader. Screenshots use a mock API and isolated demo page snapshots.

[![Synced WeRead handwritten sketch highlight cards](images/weread-doodle-cards.png)](images/weread-doodle-cards.png)
[![Zoomed lightbox for a sketch page with one-click Locate Source](images/weread-doodle-lightbox.png)](images/weread-doodle-lightbox.png)

### Create a New Document
[rs-help-keywords]: # "New Document | create manuscript | manual document | write article | Save Document"

"Library" → "New Document" → Enter title and body → "Save & Open Reader".

[![Creating a custom document in Library](images/manuscript.png)](images/manuscript.png)

In a reply's "All Features" → "New Document" → Enter title and body → "Save Document" → Confirm it is added to Library.

[![Creating and saving a Markdown document from a reply](images/chat-catalog-manuscript.png)](images/chat-catalog-manuscript.png)

### Filter & Batch Manage Library
[rs-help-keywords]: # "Library filter | search library | Batch Manage Library | batch tags | reading status | organize shelf | batch delete | has sketches | has mind map"

"Library" → Filter by reading status, source, tag, or keyword, and click "Filters" to expand format, category, and feature filters → "Batch" → Select documents → Update status, edit tags, or remove.

Verify your selection before batch removal. Removal applies strictly to the DSH standalone space.

[![Library filters and batch management toolbar](images/archive-batch.png)](images/archive-batch.png)

In a reply's "All Features" → "Update Reading Status" or "Manage Document Tags" → Search and select a document → Save changes. Click "Batch Manage Library" to enter shelf batch mode.

[![Finding a book and updating its reading status from a reply](images/chat-catalog-book-status.png)](images/chat-catalog-book-status.png)

### Switch Card Styles, List View & Reading Status
[rs-help-keywords]: # "Classic progress bar | Card view | List view | Modern gallery | classic card | vertical progress bar | shelf sort | recency | reading status | Restore Remote | Details"

"Library" → Pick a sort field and "Asc / Desc" in the top bar → Switch "Cards / List" or "Gallery / Classic" → Click a document's status pill to cycle "Unread / Reading / Finished", or click "Details" to inspect path, timestamps, and dual-track WeRead status.

Click the same list column header again to flip the sort direction. In "Icon only" mode, hover a column header to see the sort field. After manually changing a WeRead book's status, click "Restore Remote" in the status popover or Details panel to follow WeRead again.

[![Classic vertical progress-bar cards in Library](images/archive-classic-cards.png)](images/archive-classic-cards.png)
[![Library List view showing full columns and reading recency](images/archive-list-view.png)](images/archive-list-view.png)

## Immersive Reading & Annotations

### Search & Switch Documents by Collapsible Category
[rs-help-keywords]: # "switch document | search book title | collapsible folders | Recently Read | WeRead group | Clipped Documents | reader dropdown search"

"Immersive Reader" (or the book filter in "Highlight Cards", or the source picker in "Mind Map") → Click the document selector → Type keywords for live search, or collapse/expand category folders ("Recently Read / WeRead / Local Import / Clipped Documents") → Click a target document to switch immediately.

[![Reader header document picker with live search and collapsible categories](images/reader-archive-picker.png)](images/reader-archive-picker.png)

### Read Markdown & Web Clips
[rs-help-keywords]: # "Markdown typography | read MD | Immersive Reader | Contents | reading progress | two-column | font size | paper theme"

Open a document from "Library" → "Contents" to jump to a heading → "Aa" typography menu to adjust font size, line height, page width, font family, or paper tone. Reopening resumes where you left off.

[![Markdown reader typography controls](images/markdown.png)](images/markdown.png)

### Read EPUB Books & Bilingual View
[rs-help-keywords]: # "EPUB | ebook chapters | Bilingual | bilingual reading | paragraph translation | chapter translation"

Open an EPUB → "Contents" → Pick a chapter. For translation → Click "Bilingual" → Read inline translations below each paragraph.

Bilingual View requires an available model and works with Markdown and EPUB documents.

[![EPUB chapter content and Table of Contents](images/epub.png)](images/epub.png)
[![Inline paragraph translations generated with a local mock model](images/bilingual.png)](images/bilingual.png)

### Read PDF Documents
[rs-help-keywords]: # "PDF reader | PDF zoom | PDF page | PDF outline | PDF bookmarks | scanned PDF | Jump to PDF Page"

Open a PDF from "Library" → Navigate via page number or outline → Adjust zoom. Pages with a text layer support direct text selection.

[![PDF reader with outline and zoom controls](images/pdf.png)](images/pdf.png)

In a reply's "All Features" → "Jump to PDF Page" → Choose the PDF → Enter page number → "Open Page".

[![Picking a PDF and target page number inside a reply](images/chat-catalog-pdf.png)](images/chat-catalog-pdf.png)

### Add Highlights, Underlines & Wavy Lines
[rs-help-keywords]: # "quote | select text | highlight | Line | Wavy | three annotation styles | annotation"

Select text in the reader → Click "Highlight", "Line", or "Wavy" → Verify the mark in the text or right-side margin notes.

[![Three annotation styles in text with corresponding margin notes](images/highlight.png)](images/highlight.png)

### Enable Auto-Map Excerpts Continuous Capture Mode
[rs-help-keywords]: # "Auto-Map Excerpts | continuous highlight | auto add to mind map | By Chapter | Selected Card | Merge Into Card | MarginNote"

"Immersive Reader" → Click "Auto-Map Excerpts" in the top bar (use "Rules" beside it to pick the target mind map, switch between "Selected Card / By Chapter / Root Node" and "New Child Card / Merge Into Card", and set default style/color) → A floating Mind Map window opens in the top-right corner; every text selection immediately highlights and syncs into a map card on release while keeping the floating toolbar available for "Explain / Dict" or color edits.

[![Auto-Map Excerpts active with Rules panel and floating Mind Map window](images/reader-auto-excerpt-mind.png)](images/reader-auto-excerpt-mind.png)

### Edit Annotations & Margin Notes
[rs-help-keywords]: # "edit highlight | change color | switch line style | margin notes | reverse locate note | click highlight locate note | jump to source | AI Explain"

Click an existing annotation in the reading body → Automatically opens the right-side Margin Notes sidebar, scrolls to and flashes the matching note card, and lets you change color, switch style, or add comments from the floating toolbar. Click the quote inside a margin note card to jump back to the paragraph.

[![Bidirectional navigation between in-text annotations and margin note cards](images/margins.png)](images/margins.png)

### Crop PDF Figures or Formulas
[rs-help-keywords]: # "Crop Area | formula screenshot | PDF region excerpt | PDF figure | image excerpt | crop PDF"

PDF reader → "Crop Area" → Drag a rectangle over the figure or formula → Pick an annotation style → Inspect the saved image and page number in Margin Notes.

[![Cropped PDF region saved as an image excerpt](images/pdf-region.png)](images/pdf-region.png)

### Export Reading Notes for the Current Document
[rs-help-keywords]: # "Export Reading Notes | Export document notes | export notes | reader export | Markdown notes"

Open a document → Open Margin Notes → "Export document notes" → Open the downloaded Markdown file.

[![Margin notes and current-document reading notes export button](images/reader-export.png)](images/reader-export.png)

In a reply's "All Features" → "Export Reading Notes" → Pick a document → "Export Markdown Notes".

### Customize the Selection Toolbar
[rs-help-keywords]: # "selection toolbar settings | show hide buttons | toolbar rows | selection bar | toolbar wrap"

Select text → Click "Settings" at the end of the selection toolbar → Choose row count and visible buttons → Select text again to verify.

[![Selection toolbar row and button visibility settings](images/selection-settings.png)](images/selection-settings.png)

## AI Quick Query, Cards & Flashcards

### Quick Explain, Translate & Follow-Up Questions
[rs-help-keywords]: # "Explain | Translate | AI Quick Query | selection translate | Fast | Library Synthesis | follow-up"

Select a word or sentence → Click "Explain" or "Translate" → Switch between "Fast" or "Library Synthesis" → Read the explanation and ask follow-up questions.

Pin the popup to refresh lookups dynamically as you select new passages. Sample answer uses a local mock model.

[![Selection explanation and follow-up dialogue in Quick AI popup](images/quick-ai.png)](images/quick-ai.png)

### Online Dictionary Lookup & Saving Results
[rs-help-keywords]: # "dictionary | Dict | Youdao | Bing | AI contextual dictionary | pronunciation | Vocabulary | save lookup"

Select a term → "Dict" → Switch between Youdao, Bing, or AI → Check definitions and pronunciation → Save to Vocabulary as needed.

Quick Explain results can also be saved as a note card, clipped document, Mind Map node, or Staging Board item.

[![Demo dictionary entry and pronunciation controls](images/dictionary.png)](images/dictionary.png)

In a reply's "All Features" → "Online Dictionary" → Choose Local, Youdao, or Bing → Enter word → "Find".

The demo word `evidence` has been verified with Bing definitions; Youdao did not return a displayable definition during this run and remains pending retest.

[![Looking up definitions from the local dictionary inside a reply](images/chat-catalog-dictionary.png)](images/chat-catalog-dictionary.png)

### Find & Edit Highlight Cards
[rs-help-keywords]: # "Highlight Cards | filter cards | card tags | edit note | jump to source | locate highlight"

"Highlight Cards" → Filter by tag, style, or keyword, and click "Filters" for semantic colors, source, type, and date range → Locate the target card → Edit comments or click the source link to jump back to the original passage.

"Today" counts from local midnight. WeRead cards prefer the original remote highlight or sketch creation time.

[![Highlight card filtering, source links, and single-card actions](images/cards.png)](images/cards.png)

In a reply's "All Features" → "Search Excerpts" → Search by title or quote → Open source, edit excerpt, add to Staging, or add to Flashcards.

[![Searching and acting on excerpts by keyword inside a reply](images/chat-catalog-excerpts.png)](images/chat-catalog-excerpts.png)

### Switch Between Card and List Views & Expand Quotes
[rs-help-keywords]: # "excerpt list | Cards and List | title wrap | Expand | More actions | highlight layout"

"Highlight Cards" → Click "Cards" or "List" in the toolbar → Confirm book titles, chapters, and quotes display cleanly. Click "Expand" on long quotes, click sketch pages to zoom, and find Mind Map, Flashcard, and Details actions under "More".

In a narrow Companion Sidebar, secondary actions are also available under "More". Change the default view under "Settings & Connectors → Reading & Cards".

[![Full-screen Highlight Cards List view](images/cards-list.png)](images/cards-list.png)
[![Highlight Cards List view inside the narrow Companion Sidebar](images/cards-list-narrow.png)](images/cards-list-narrow.png)
[![Switching the default Highlights view in Reading & Cards settings](images/highlight-layout-settings.png)](images/highlight-layout-settings.png)

### Switch Between Grid & Masonry Card Layouts
[rs-help-keywords]: # "Masonry | masonry highlights | Grid layout | card whitespace | compact multi-column cards"

"Highlight Cards" → Switch to "Cards" view → Click "Grid / Masonry" in the toolbar → Verify cards of varying lengths pack tightly across columns without vertical row gaps.

Card `#tags` are cleanly tucked inside each card's "More → Tags" menu by default; you can enable persistent corner tags under "Settings & Connectors → Reading & Cards".

[![Compact multi-column Masonry layout for Highlight Cards](images/cards-masonry.png)](images/cards-masonry.png)

### Attach Images to Notes, Cards, Staging & Mind Map Nodes
[rs-help-keywords]: # "Add Image | attach image to note | card image | paste screenshot | Staging image | Spark image | Node Image | lightbox"

In Margin Notes, Highlight Cards, Sparks & Todos, Staging Board, or Mind Map nodes → Click "Image / Add Image / Node Image", or press Ctrl / ⌘ + V inside the input box to paste a clipboard screenshot directly → Click any rounded thumbnail to view the full-resolution image.

Image attachments work in the DSH standalone space, deduplicate automatically by content hash, and bundle completely into full-library `.zip` backups.

[![Adding and previewing image attachments on Highlight Cards and notes](images/card-note-image-attach.png)](images/card-note-image-attach.png)

### Sort Cards by Book Chapter Order & Inspect Details
[rs-help-keywords]: # "Book Order | sort by chapter | card sort | highlight time sort | comment count sort | Timestamp | card details | Restore Style"

"Highlight Cards" → Pick a single book in the book dropdown (or click "Cards" on a book in Library) → Automatically switches to "Sort: Book Order" ascending → Toggle "Timestamp" to show/hide card dates, or click "More → Details" to inspect chapter offset, sync metadata, and "Restore Style".

Switching back to "All Books & Docs" automatically restores your library-wide default sort preference (also editable in the filter bar or "Settings & Connectors → Reading & Cards").

[![Single-book automatic Book Order sorting and Card Details sync profile](images/cards-book-order.png)](images/cards-book-order.png)

### Jump to Linked Flashcards from Card Details
[rs-help-keywords]: # "View Card | locate linked flashcard | jump from highlight to flashcard | view linked entry"

"Highlight Cards" → On an excerpt already added to flashcards, click "More → Details → View Card" → Verify the matching item opens expanded and highlighted inside "Vocabulary".

[![Linked flashcard expanded and highlighted after jumping from Card Details](images/cards-linked-flashcard.png)](images/cards-linked-flashcard.png)

### Edit WeRead Thoughts & Compare Originals
[rs-help-keywords]: # "edit thought | WeRead thought | Edited Locally | Original | Restore Original | delete single note | Deleted Remotely | WeRead thought edit"

"Highlight Cards" (or Reader Margin Notes) → Click "Edit" or "Delete" beside a note → Saving edits to a WeRead thought shows an "Edited Locally" badge → Click "Original" to compare the original WeRead thought or click "Restore Original".

Each WeRead thought on the same highlight can be edited, compared, restored, or deleted individually. Local edits and deletions persist across Incremental Sync and Full Re-sync. Retained remote-deleted cards display a "Deleted Remotely" indicator.

[![Comparing original WeRead thought after local edit and viewing Deleted Remotely badge](images/highlight-thought-compare.png)](images/highlight-thought-compare.png)

### Batch Organize or Export Highlights
[rs-help-keywords]: # "batch highlights | batch color | batch style | Batch Delete | export highlights | export Markdown | batch manage cards"

"Highlight Cards" → "Batch" → Check cards → Add/remove tags, recolor, switch styles, batch "Add to Staging", or export Markdown.

Verify your selection before deleting. Cleanup applies strictly to the DSH standalone space.

[![Highlight Cards batch management and export controls](images/cards-batch.png)](images/cards-batch.png)

### Create Vocabulary Cards or Excerpt Flashcards
[rs-help-keywords]: # "Vocabulary | create flashcard | New flashcard | Q&A card | Add Flashcard | SRS"

Save from dictionary lookup, click "Add Flashcard" on any highlight card, or open "Vocabulary & Terms (Flashcards)" → "New flashcard" → Fill in question and answer → "Save flashcard".

[![Creating a Q&A flashcard inside Vocabulary](images/flash-create.png)](images/flash-create.png)

### Review Due Flashcards
[rs-help-keywords]: # "Due today | review flashcards | flashcards | flashcard quiz | recall meaning | context guess | audio recall | review interval | SRS review"

"Vocabulary & Terms (Flashcards)" → "Due today" → "Start flashcard quiz" → Flip card → Rate "Again", "Good", or "Mastered".

Switch between recall, context, and listening modes. Shortcuts: Space to flip, 1 / 2 / 3 to rate, R to replay audio, ← / → to switch cards.

[![Flipped flashcard with mastery rating buttons](images/flash-review.png)](images/flash-review.png)

In a reply's "All Features" → "Review Due Flashcards" → "Answer" → Rate mastery → Next card.

[![Flipping and rating a flashcard directly inside a reply](images/chat-catalog-flashcards.png)](images/chat-catalog-flashcards.png)

## Sparks, Todos & Staging Board

### Capture Sparks & Reading Todos
[rs-help-keywords]: # "Spark | Reading Todo | New Reading Todo | priority | repeat cycle | linked document | quick capture"

"Sparks & Staging" → Choose "Spark" or "Reading Todo" → Fill in details and save. Todos support priority, reminders, recurrence, and linked documents.

You can also capture from Overview or "RS Quick Hub" and press Ctrl / ⌘ + Enter to save quickly.

[![Reading Todo reminder and linked document options](images/todo.png)](images/todo.png)

In a reply's "All Features" → "New Spark Note" or "New Reading Todo" → Fill in and save. Click "View Sparks" to filter existing entries.

[![Saving a Spark note directly from a reply](images/chat-catalog-note.png)](images/chat-catalog-note.png)

### Handle Todo Reminders & Export to Calendar
[rs-help-keywords]: # "todo reminder | due reminder | snooze 15 min | calendar export | ics | Mark Done"

When a todo is due → Open the reminder → Mark done, snooze, or open the linked document. To add it to a calendar → Export a single ICS file.

[![Due todo reminder and calendar ICS export actions](images/todo-reminder.png)](images/todo-reminder.png)

In a reply's "All Features" → "View Reading Todos" → "Mark Done". Check "Show completed" to restore completed todos.

[![Filtering, completing, and restoring todos inside a reply](images/chat-catalog-todo.png)](images/chat-catalog-todo.png)

### Collect, Reorder & Merge Staging Items
[rs-help-keywords]: # "Staging Board | Add to Staging | Stage | scratchpad | merge items | reorder staging | pin staging | collect excerpts"

From text selection, cards, mind maps, or Sparks → "Add to Staging" (or compact "Stage") → Pin, reorder, or select multiple items to merge on the Staging Board.

Scroll inside the staging list when you have many items.

[![Staging Board list scrolling and reordering controls](images/synapse.png)](images/synapse.png)

In a reply's "All Features" → "Add to Staging" → Enter content and submit. Click "Open Staging Board" to keep organizing.

### Convert Staging Items to Sparks, Todos or Chat Context
[rs-help-keywords]: # "To Spark | To Todo | convert staging | compose staging | send to chat | keep original"

"Staging Board" → Check items → "To Spark" or "To Todo" → Choose whether to keep the original staged item → Verify in your Sparks or Reading Todos list.

To continue discussing → Click "Insert" on one item, or select multiple items to compose into the DSH chat input.

[![Staging Board conversion confirmation and chat compose actions](images/synapse-convert.png)](images/synapse-convert.png)

## Mind Map

### Find & Batch Manage Mind Maps
[rs-help-keywords]: # "All Maps | map preview | mind map gallery | batch manage mind maps | book maps | batch delete mind maps"

"Mind Map" → "All Maps", or "Library" → "Mind Map" tab → Filter → Open a map or enter batch management.

[![Mind Map preview gallery and batch management entry](images/mind-gallery.png)](images/mind-gallery.png)

In a reply's "All Features" → "Search Mind Maps" → Enter a title or node keyword → "Open Map Node".

### Edit Mind Map Nodes & Layout
[rs-help-keywords]: # "mind map canvas | Canvas Style | structured outline | floating topic | relationship arrow | group frame | card style | map layout | linked excerpt | undo"

Open a mind map → Add or edit nodes → Click "Style" in the top bar to switch among 5 node card styles, layout directions, and branch curve types → Click the icon-only badge in a node's top-right corner to inspect its linked highlight inside an inline reader popup.

Press Ctrl / ⌘ + Z to undo. When you click "Add to Map" on selected text in the reader, both open floating Mind Map windows and the main canvas render the new node immediately.

[![Mind Map canvas and node editing controls](images/mind-edit.png)](images/mind-edit.png)

### Click a Node for the Floating Lookup & Edit Toolbar
[rs-help-keywords]: # "Mind Map Node Floating Toolbar | node menu | node Explain | node Translate | node Dict | node Speak | Node Image"

"Mind Map" → Single-click any node card → Use the dual-row floating toolbar around the node to run Explain, Translate, Dict, Syntax, Add to Staging, Quote & Ask, Speak, or add child/sibling nodes, edit notes, upload or Ctrl / ⌘ + V paste node images, set node colors, toggle Group Frames, and transfer across spaces.

Click the settings icon at the end of the toolbar to show or hide individual buttons as needed.

[![Dual-row floating lookup and editing toolbar on a selected Mind Map node](images/mind-node-toolbar.png)](images/mind-node-toolbar.png)

### AI Extract a Mind Map from Documents
[rs-help-keywords]: # "AI Extract from Library | mind map from a book | extract mind map | generate mind map | full book extract | highlights extract | extraction scope | detail level | EPUB chapters"

"Mind Map" → "AI Extract from Library" → Choose source document, scope, and detail level → Create a new map or merge into the current map.

Requires an available model. The generated map in the screenshot uses a local mock model.

[![Extraction scope and output options for AI Extract from Library](images/mind-derive.png)](images/mind-derive.png)
[![Sample Mind Map generated from reading highlights](images/mind-derive-result.png)](images/mind-derive-result.png)

In a reply's "All Features" → "Generate Mind Map from Text" → Enter title and body → "Generate & Save Map". You can also click "New Blank Mind Map".

[![Generating and saving a Mind Map from text inside a reply](images/chat-catalog-mind.png)](images/chat-catalog-mind.png)

### Expand Branches, Write Back Replies & Export
[rs-help-keywords]: # "Expand Branch | AI Writeback | merge into map | Mermaid | export mind map | HD PNG | SVG | Markdown outline"

Select a node → "Expand Branch" → Finish co-reasoning in DSH chat → Click "RS" → "Map Writeback" in the reply footer, or open "AI Writeback" in Mind Map to paste a Mermaid diagram / Markdown outline → "Apply to Canvas".

To take your map elsewhere → Open the Mind Map export menu and pick SVG, PNG, or Markdown.

[![AI Writeback panel and Mind Map export options](images/mind-writeback.png)](images/mind-writeback.png)

### 3-Mode Authorized Mind Map Writeback & Undo Replace in Chat
[rs-help-keywords]: # "Mind Map Writeback | 3-mode writeback | Append to Node | Replace Whole Map | Undo Replace | Save as New Map | rs_propose_mindmap"

"Mind Map" → "Co-Reason with AI" (or click "RS" → "Map Writeback" under any AI reply containing a map/outline) → In the writeback card, switch between "Append to Node / Replace Whole Map / Save as New Map" → Click "Authorize Writeback" to save directly and refresh the canvas.

Choosing "Replace Whole Map" automatically saves a full snapshot of the previous map; you can click "Undo Replace" on the card anytime for lossless recovery.

[![3-Mode Mind Map Writeback card with target node tree picker](images/chat-mindmap-writeback-auth.png)](images/chat-mindmap-writeback-auth.png)

### Cross-Space Targeted Transfer to Any Mind Map Node
[rs-help-keywords]: # "Pin to Map | Send to Node | cross-space transfer | Send to | target mind map node | chart to mind map | Transfer Text & Media"

From the reader/chat selection toolbar, Highlight Cards, Margin Notes, Sparks & Todos, Staging Board, Visual Canvas charts, or the reply footer "RS" menu → Click "Send to / Pin to Map / Send to Node / Transfer Text & Media" → Search and select a specific parent node in the target mind map (or switch destination to Document Note, Spark/Todo, Staging Board, Standalone Card, or Visual Canvas) → Confirm delivery.

Visual charts and chat reply images automatically generate high-resolution snapshots attached to the target node or card.

[![Cross-space targeted transfer dialog with Mind Map node tree search](images/cross-space-transfer-modal.png)](images/cross-space-transfer-modal.png)

## Visual Canvas

### Star & Manage the Visual Canvas Chart Library
[rs-help-keywords]: # "Visual Canvas | visual charts | Star chart | unstar chart | chart library | Starred | All History | Clear unstarred history | chart tags | Batch Delete | batch Add to Staging | export chart | AI Note Organizer category"

In the chart card header inside Chat, RS Quick Hub, Companion Sidebar, or Full Workspace → Click "Star chart" (click "Starred" again to unstar) → Open "Visual Canvas" and switch across "Current Chat / All History / Starred" to verify.

In "All History" or "Starred", filter by keyword, chart type (including the dedicated "AI Note Organizer" category), or `#tag` → Enable multi-select for "Batch star", "Add to Staging", or "Batch Delete". In "All History", click "Clear unstarred history" to purge temporary diagrams while keeping all starred charts.

"Current Chat" shows only charts from the active thread. Chat charts offer "Go to Chat" to return to the originating turn, while book-generated "Note Board" cards link directly via "Digest" or "Source Book". Deletion tombstones are preserved in backups so restoring an older backup will not bring back deleted charts. Demo chat charts in screenshots were generated by a local mock model.

[![Full-workspace Visual Canvas space and Starred chart library](images/visual-charts-library.png)](images/visual-charts-library.png)
[![Visual Canvas All History archive and one-click Clear unstarred history](images/visual-charts-history.png)](images/visual-charts-history.png)

### Generate Note Boards & Digests with AI Note Organizer
[rs-help-keywords]: # "Organize Notes | AI Note Organizer | Digest | Note Board | dual-view organize | OCR Enrich | noise cleanup | confirmation card | book note organize | batch organize highlights | readingspace-note-organizer | rs_get_note_organize_bundle | rs_propose_note_organization | rs_apply_note_organization"

Click "Organize" in the footer of a Library card/row (or "More → Organize Notes" to choose among 4 modes), click "Organize Notes" in the Immersive Reader header, or click "Organize Notes / OCR Enrich" in the Highlight Cards batch bar or single-card More menu → Automatically switches to DSH chat with a pre-filled prompt → Once sent, AI invokes `rs_get_note_organize_bundle` and `rs_propose_note_organization` to render an interactive confirmation card → Review all four tabs ("Note Board", "Digest", "Card Governance", "Todos & Map") and check desired items → Click "Confirm & Save" to commit atomically.

After saving, both "Digest" and "Note Board" shortcuts light up on the source book in "Library" (Digests are stored under `.reading-space/essence-notes/` without cluttering the bookshelf as duplicate books). Viewing a Digest in the reader offers one-click "Source Book" and "Note Board" links, and filtering "Visual Canvas" by "AI Note Organizer" jumps back to "Digest" or "Source Book". Deleting noise cards records local tombstones to prevent WeRead re-sync resurrection and strictly operates inside the DSH standalone library without ever touching external `.obsidian` vaults. Full-library `.zip` backups automatically include and restore Digests.

Note: Confirmation card and organizer sample screenshots were generated using isolated demo data and simulated organizer output.

[![Library cards and list rows displaying generated Digest and Note Board shortcuts](images/note-organizer-entry-shelf.png)](images/note-organizer-entry-shelf.png)
[![Four-tab review and atomic Confirm & Save card at the end of a DSH reply](images/note-organizer-confirm-card.png)](images/note-organizer-confirm-card.png)
[![Viewing a book-attached Digest in Immersive Reader with top-bar organizer menu and back-links](images/note-organizer-essence-reader.png)](images/note-organizer-essence-reader.png)
[![Inspecting a Note Board under the AI Note Organizer filter in Visual Canvas](images/note-organizer-visual-essence.png)](images/note-organizer-visual-essence.png)

### Import External SVG or HTML Charts
[rs-help-keywords]: # "Import Chart | import SVG | import HTML | upload SVG | paste HTML chart | manual import chart | external chart"

In the workspace or right-sidebar "Visual Canvas" top bar → Click "Import Chart" → Choose a local `.svg` / `.html` file or paste source code, verify the live sandbox preview, and enter title, category, and `#tags` → Click "Save to Starred" to view the card tagged "Imported" under "Starred".

Charts are saved in the DSH standalone space. Previews render inline SVG, HTML, and CSS inside an isolated sandbox that blocks scripts and external network loads. HTML exports also run sandboxed, and SVG exports use vector image mode.

[![Importing an external SVG or HTML chart with live sandbox preview](images/visual-charts-import.png)](images/visual-charts-import.png)

## Audio Reader

### Read Text Aloud & Manage the Playback Queue
[rs-help-keywords]: # "Read Aloud | Speak | audio book | Mini Player | Audio Playback Queue | continuous playback | reorder queue | pause audio"

Select a sentence or passage → "Speak" → Open "Audio Reader" or the Overview "Mini Player" → Open the playback queue → Reorder, pause, or toggle continuous playback.

Dictionary pronunciations and voice previews always stop automatically after finishing once.

[![Audio Reader player and playback queue](images/audio-queue.png)](images/audio-queue.png)

In a reply's "All Features" → "Read Text Aloud" → Enter text → "Start Reading Aloud". Click "Audio Playback Queue" to inspect active playback.

### Choose a Voice Engine & Reconnect Speech
[rs-help-keywords]: # "Edge TTS | Cloud Speech API | System Voice | preview voice | reconnect Edge | Azure | SiliconFlow | DashScope"

"Settings & Connectors" → "Edge TTS & Speech" → Choose "System Voice", "Edge TTS", or "Cloud Speech API" → Pick a voice and preview it.

The screenshot verifies the configuration entry. Edge TTS requires keeping the Microsoft Edge speech companion tab open. Cloud Speech API requires entering your provider credentials.

[![Speech engine selector and voice preview configuration](images/voice.png)](images/voice.png)

## DSH Chat Integration

This section uses a local mock model and isolated demo data; all UI states and submitted results are live captures.

### Search All Features Inside a Reply
[rs-help-keywords]: # "All Features | search operation menu | expand feature catalog | more actions | inline panel"

Send `RS` → Click "All Features" at the end of the reply → Pick a category or type keywords → Click an action → Verify the inline form or target page.

Searching "WeRead renewal" jumps to the WeRead connector settings; "history charts" opens Visual Canvas history; "import SVG" opens the external chart import modal.

[![Searchable ReadingSpace feature catalog inside a reply](images/chat-catalog-overview.png)](images/chat-catalog-overview.png)
[![Finding the external SVG chart import entry by keyword](images/chat-catalog-search.png)](images/chat-catalog-search.png)

### Save a Session Reply as a Highlight Card
[rs-help-keywords]: # "Process Session Replies | previous reply | Save as Card | quote reply | save excerpt from reply"

After completing a turn → Send `RS` → "All Features" → "Process Session Replies" → Pick a reply → "Save as Card" → Review text → "Save Excerpt".

From the same panel you can also save the full reply, add to Staging, generate a Mind Map, read aloud, or quote.

[![Selecting a previous reply and previewing the excerpt to save](images/chat-catalog-reply.png)](images/chat-catalog-reply.png)

### Import a PDF from a DSH Reply
[rs-help-keywords]: # "import PDF in reply | import attachment | chat import | PDF attachment | import panel | Choose PDF File"

"ReadingSpace Actions" → "Import PDF" → Pick a turn attachment or a local file → Verify title and tags → "Import to ReadingSpace" → "Open in Reader".

You can also ask DSH to "open the ReadingSpace PDF import panel". If you only mention a filename, path, or `@` reference, click "Choose PDF File". Supports single files up to 128 MiB; duplicate files let you open the existing Library entry.

[![Selecting an attached PDF from the default action menu and confirming metadata](images/chat-operation-import.png)](images/chat-operation-import.png)
[![Choosing a local PDF at the end of a reply when no file was attached](images/chat-action-picker.png)](images/chat-action-picker.png)
[![Confirming book title and tags after selecting a PDF in the reply](images/chat-action-import.png)](images/chat-action-import.png)

### Select Excerpts to Add to Staging in a DSH Reply
[rs-help-keywords]: # "select excerpts in reply | chat excerpts | excerpts to Staging | chat Staging Board | pick excerpts"

"ReadingSpace Actions" → "Recent Excerpts" → Review quotes and sources → Check items → "Add to Staging" → "Open Staging Board".

You can also ask DSH to query excerpts by book title, chapter, or keyword. The exact count is shown in the panel.

[![Checking recent excerpts inside the default action menu](images/chat-operation-excerpts.png)](images/chat-operation-excerpts.png)
[![Selecting excerpts to add to Staging inside a DSH reply](images/chat-action-excerpts.png)](images/chat-action-excerpts.png)

### Locate Excerpt Sources & Generate a Mind Map in a Reply
[rs-help-keywords]: # "Locate Source | excerpt to mind map | multi-select generate map | check excerpts | Open Map"

"ReadingSpace Actions" → "Recent Excerpts" → Click "Locate Source" on an item → Verify the quote in the floating reader popup. Check desired excerpts → "Generate Map" → "Open Map" → Verify linked documents, chapters, and excerpt sources.

[![Jumping from a reply excerpt to the floating reader popup](images/chat-excerpt-origin.png)](images/chat-excerpt-origin.png)
[![Generating a Mind Map from two selected excerpts](images/chat-action-mindmap.png)](images/chat-action-mindmap.png)

### Set a Reading Reminder in a DSH Reply
[rs-help-keywords]: # "chat reading reminder | set reminder in reply | create todo from chat | Edit Reminder | book reminder"

"ReadingSpace Actions" → "Reading Reminder" → Search and pick a linked document → Enter note, time, and recurrence → "Save Reminder" → "View Reading Todos".

You can also state the book title and time directly in chat. Use "Edit Reminder" to reschedule. Due reminders appear while DSH is running.

[![Searching a document and setting a reading reminder from the default action menu](images/chat-operation-reminder.png)](images/chat-operation-reminder.png)
[![Configuring linked book and reminder schedule inside a DSH reply](images/chat-action-reminder.png)](images/chat-action-reminder.png)

### Dismiss the Selection Toolbar in Chat
[rs-help-keywords]: # "dismiss selection toolbar | click input box hide toolbar | chat text selection | Escape"

Select text in a DSH reply → Confirm the ReadingSpace selection toolbar appears → Click the chat composer, click outside the toolbar, or press Esc → The toolbar closes. Clicking the inline note input inside the toolbar keeps it open for editing.

[![ReadingSpace selection toolbar shown after highlighting text in a DSH reply](images/chat-selection-toolbar.png)](images/chat-selection-toolbar.png)

### Search Library Inside a Reply
[rs-help-keywords]: # "Search Library | search books in reply | chat book lookup | find document"

"ReadingSpace Actions" → "Search Library" → Enter a title or keyword → "Find" → Review reading status → "Open Reader".

[![Searching real Library documents and launching the reader at the end of a reply](images/chat-operation-library.png)](images/chat-operation-library.png)

### Continue Reading from a Reply
[rs-help-keywords]: # "Continue Reading | last reading position | resume reading | reading progress | Resume Position"

"ReadingSpace Actions" → "Continue Reading" → Verify the document and saved position → "Resume Position".

[![Returning to a saved page or reading position from the end of a reply](images/chat-operation-resume.png)](images/chat-operation-resume.png)

### Look Up User Guide Screenshots in a Reply
[rs-help-keywords]: # "User Guide | guide screenshots | search steps | in-chat help"

"ReadingSpace Actions" → "User Guide" → Enter a feature name → "Find" → Read the steps → Click any screenshot to open the full-resolution image.

[![Viewing user guide steps and screenshots at the end of a reply](images/chat-operation-guide.png)](images/chat-operation-guide.png)

### Open the Cited Source or Process a Reply
[rs-help-keywords]: # "Open Source | source page | Save Reply Only | clip reply | Generate Map | Read Aloud"

Ask ReadingSpace to read a specific page of a PDF → Check the book title and page number at the end of the reply → "Open Source".

Whenever a reply has content, you can click "Save Reply Only", "Add to Staging", "Generate Map", or "Read Aloud". Screenshot uses a local mock model calling the real document reader tool.

[![Opening the cited source, saving the reply, generating a map, or reading aloud beneath an answer](images/chat-operation-reply.png)](images/chat-operation-reply.png)

### Reference Books, Cards or Mind Maps in Chat
[rs-help-keywords]: # "@ reference | chat mention | reference highlight | reference book | reference mind map | DSH composer"

DSH input box → Type `@` and a keyword → Pick a document, highlight card, or mind map node → Confirm the reference chip appears → Add your question.

[![ReadingSpace reference chips inside the DSH chat composer](images/chat-reference.png)](images/chat-reference.png)

### Clip Selections, Q&A Turns or Export Conversations
[rs-help-keywords]: # "RS menu | clip | conversation clip | Export Conversation | multi-turn select | Clip Q&A | Save Reply Only | chat selection"

Save only a selection → Highlight text in chat → "Clip" → View it in Library.

Save one turn → Reply footer "RS" menu → "Clip Q&A" or "Save Reply Only".

Save multiple turns → Reply footer "RS" menu → "Export Conversation" → Check turns and enter a title → "Merge & Read".

[![Export Conversation entry inside a simulated chat](images/chat-clip.png)](images/chat-clip.png)
[![Reviewing the clipped Q&A inside Immersive Reader](images/chat-clip-result.png)](images/chat-clip-result.png)

### Let the Companion Skill Query & Write Back
[rs-help-keywords]: # "companion skill | agent tools | rs_search_knowledge | rs_read_document | rs_save_card_or_note | rs_upsert_mindmap | AI reading assistant"

Ask `readingspace-companion` in DSH to search your knowledge base → Review returned documents and citations → Ask DSH to save results to Highlight Cards, Sparks, Reading Todos, or Mind Maps as needed.

[![Working with Knowledge Base context inside a DSH conversation](images/chat-reference.png)](images/chat-reference.png)

## Search, Storage & Backup

### Global Search & Jump Back to Source
[rs-help-keywords]: # "Global Search | search full text | search mind map nodes | EPUB full-text search | knowledge base search"

"Global Search" → Enter keywords → "Global Search" → Open matching documents, highlight cards, Sparks, or mind map nodes.

[![Global Search matches and direct open buttons](images/search.png)](images/search.png)

In a reply's "All Features" → "Global Search" → Enter keywords → Jump directly from results to the matching document, highlight, Spark, or mind map node.

[![Searching and opening matching items from inside a reply](images/chat-catalog-global.png)](images/chat-catalog-global.png)

### Check Standalone Directory & Export Backups
[rs-help-keywords]: # "Storage & Backup | standalone directory | full library backup | export ZIP | lightweight snapshot | backup originals | JSON backup"

"Settings & Connectors" → "Storage & Backup" → Verify the standalone directory path → Export a full ZIP archive or lightweight JSON snapshot.

Choose ZIP to include binary book originals (PDF / EPUB / Markdown) and covers; JSON stores structured data only.

[![Storage directory path with ZIP and JSON backup export controls](images/backup.png)](images/backup.png)

In a reply's "All Features" → "Export Full Backup" → "Download Full Library ZIP" → Check your download record.

[![Generating and downloading a full-library ZIP backup from a reply](images/chat-catalog-backup.png)](images/chat-catalog-backup.png)

### Merge Import or Full Replace Restore
[rs-help-keywords]: # "Import Knowledge Base backup | Full Replace | Merge import | restore library | import ZIP | restore backup"

"Settings & Connectors" → "Storage & Backup" → Under "Import Library Backup", select a ZIP / JSON file → Choose restore mode → "Execute backup import" → Verify documents and cards.

"Full Replace" replaces the current standalone library; export a backup of your current library first.

[![Backup file selection and restore mode controls](images/restore.png)](images/restore.png)

In a reply's "All Features" → "Restore from Backup" → Choose file and mode in the restore panel → Confirm to run.

### View Reading, Sync & Backup Status Notices
[rs-help-keywords]: # "status notice | Due today | sync paused notice | sync interrupted notice | backup complete notice | dismiss notice"

When the workbench, Companion Sidebar, or DSH chat shows a status notice → Click "Review Now", "Inspect & Restore", or "View Library" → Verify the corresponding flashcards, sync panel, or Library view. Use the close button to dismiss; each event notifies only once.

Each reading reminder notifies once when due and advances recurring schedules to the next cycle.

[![Status notice showing restored counts and quick View Library button after backup restore](images/status-notice.png)](images/status-notice.png)

## Settings & Connectors

### Switch UI Skins, Themes & Button Styles
[rs-help-keywords]: # "Classic Study | Nebula Cabin | Feather Stage | UI skin | color theme | Light Dark mode | Emoji | Lucide | Icon only | Icon + label | Label only | default view"

"Settings & Connectors" → "Appearance & Nav" → Choose UI skin, color palette, and color mode → Pick Lucide / Emoji icons, button display mode, and Library default view and card style.

[![Decoupled UI skins, color palettes, and button display settings](images/appearance.png)](images/appearance.png)

### Switch Interface Language (Chinese / English / Japanese & Follow System)
[rs-help-keywords]: # "Language | Chinese English Japanese | trilingual | switch language | English UI | Japanese UI | Follow system | i18n | locale"

"Settings & Connectors" → "Appearance & Nav" → Under "Language", select "Follow system", "中文", "English", or "日本語"; or click the top-bar Skin & Theme switcher button and pick a language directly at the bottom of the popover → The entire workbench, Companion Sidebar, floating mini windows, action panels, and default AI prompts hot-switch immediately with no restart or reload. "Follow system" tracks the DSH host or OS locale (defaulting to English for other locales).

[![Switching interface language in Settings (Follow system / 中文 / English / 日本語)](images/appearance-language.png)](images/appearance-language.png)

[![Switching interface language directly from the top-bar Skin & Theme popover](images/workbench-language-popover.png)](images/workbench-language-popover.png)

### Customize Library Reading Status Colors & Icons
[rs-help-keywords]: # "reading status color | reading status icon | Reading color | Unread color | Finished color | custom status badge | Restore default status styles"

"Settings & Connectors" → "Appearance & Nav" → Under "Reading Status Badge Colors & Icons", pick colors and icons individually for Reading, Unread, and Finished → Return to "Library" to verify live updates on card top-right badges and list pills. Click "Restore default status styles" to reset to the default blue/amber/green scheme.

[![Customizing Reading, Unread, and Finished badge colors and icons](images/reading-status-custom.png)](images/reading-status-custom.png)

### Customize Navigation & Highlight Palette
[rs-help-keywords]: # "navigation customize | show hide spaces | reorder tabs | highlight palette | custom highlight color | Save palette | default sort"

Click the customize button beside navigation → Check spaces and reorder them. Highlight colors, default sorting, and card timestamps live under "Settings & Connectors" → "Reading & Cards" → Adjust colors or default sort preferences → "Save palette".

[![Showing, hiding, and reordering navigation tabs](images/navigation.png)](images/navigation.png)
[![Reading & Cards extensible highlight palette](images/palette.png)](images/palette.png)

### Configure AI Models & Prompts
[rs-help-keywords]: # "AI Models & Prompts | unified master model | assign per feature | online model | prompt templates | quick query templates | margin explain model"

"Settings & Connectors" → "AI Models & Prompts" → Choose a unified master model or assign dedicated models per feature → Edit prompts or quick-query micro-templates → Save and test a lookup.

Mind Map auto-generation supports choosing its own dedicated model.

[![AI model routing and prompt template editor](images/ai-model.png)](images/ai-model.png)

### Configure AI Note Organizer, Mark Library & AI-Guided Customization
[rs-help-keywords]: # "AI Note Organizer settings | reading mark library | starter presets | E-Book Starter | Paper Handwriting Starter | Academic Paper Deep-Read | margin mark | inline mark | organize modes | Paper Book Photo | book page dewarp | Skill template | Let AI Customize | Optimize with AI | config preview card | rs_propose_note_organizer_config | rs_update_note_organizer_config | local OCR | Tesseract | Overview Board | Concept Atlas | Cornell Two-Column | Reading Trail & Recall"

"Settings & Connectors" → "AI Models & Prompts" → Scroll to "AI Note Organizer" → Pick directly from 3 starter presets ("E-Book Starter (4 Marks)" [default] / "Paper / Handwriting Starter (6 Marks)" / "Academic Paper Deep-Read (6 Marks)"; custom configs stay local), 5 organize modes ("Structured Columns" / "Clean & Enrich" / "Topic Synthesis" / "One-Page Brief" / "Paper Book Photo", supporting both e-books/WeRead sketches and physical book photos), and 4 Note Board layouts ("Overview Board" / "Concept Atlas" / "Cornell Two-Column" / "Reading Trail & Recall") → Every change saves immediately and dynamically refreshes the `readingspace-note-organizer` skill without restarting DSH.

To skip manual forms, click "Let AI Customize" or "Optimize with AI" at the top → Answer 2–3 questions about your reading habits in DSH chat → Review the generated "ReadingSpace AI Organizer Config Preview" card at the end of the reply → Click "Confirm & Apply Now" (or confirm explicitly in chat so AI calls `rs_update_note_organizer_config` directly).

For fine-grained control, expand the 3 collapsible advanced sections below: custom reading mark rules (clear field labels, common scope presets, add/edit/reorder, and reset to defaults), organize modes & Skill prompt templates (including "Paper Book Photo" with pure-pixel page dewarping, raw-pixel evidence crops, and dual-perspective annotated boards, plus one-click dynamic variable insertion and live Skill preview), and cross-platform Vision & local OCR environment diagnostics (supporting multimodal direct vision, local offline `tesseract` OCR pre-extraction, automatic detection of optional page-dewarp script `scan-book-page` / `READINGSPACE_SCAN_SCRIPT`, and lossless text fallback across Windows / macOS and Desktop / Web).

Note: The AI config preview confirmation card screenshot was generated with a mock model.

[![AI Note Organizer overview with AI customization entry, 3 starter presets, 5 modes, and 4 Note Board layouts](images/note-organizer-settings.png)](images/note-organizer-settings.png)
[![Expanded advanced editor showing labeled reading mark rules and 5 organize mode templates](images/note-organizer-modes.png)](images/note-organizer-modes.png)
[![One-click AI Note Organizer configuration preview card generated in chat](images/note-organizer-config-card.png)](images/note-organizer-config-card.png)

### Manage WeRead Account & Session Renewal in Connectors
[rs-help-keywords]: # "WeRead connector | Verify & Renew | WeRead renewal | Re-link QR | Clear Cookie | Sign Out WeRead | remote-delete default | WeRead connector"

"Settings & Connectors" → "Connectors" → "Connect WeRead" → Check connection status or click "Verify & Renew" → Re-link via QR code, paste a browser cookie, configure scheduled sync and remote-delete defaults, or click "Sign Out & Clear Cookie".

Signing out clears the local cookie while preserving all synced books, highlights, sketches, and notes. Switching accounts keeps books isolated per account. Full replace restores keep your local login session. If WeRead triggers rate limiting or access restrictions, auto-sync and manual checks pause during cooldown; once cooldown ends, click "Try Resuming Sync".

[![Managing WeRead connection, renewal, and sync policies in Connectors](images/weread-connector.png)](images/weread-connector.png)

[![Paused WeRead connector state showing cooldown retry time after server rate limiting](images/weread-connector-cooldown.png)](images/weread-connector-cooldown.png)

### Connect an Obsidian Vault & Sync Cards
[rs-help-keywords]: # "Obsidian | Direct Mount | Standalone + Sync | Mode A | Mode B | Two-Way Merge Sync | Remove DSH Imported Copies | import Obsidian cards"

"Settings & Connectors" → "Connectors" → Enable Obsidian → Choose a folder containing `.obsidian` → Pick Direct Mount or Standalone + Sync.

In Standalone + Sync → Choose Import, Export, or Two-Way Merge Sync → Verify counts. "Remove DSH Imported Copies" touches only copies inside the DSH standalone library and never modifies your Obsidian Vault.

[![Two Obsidian Vault connection modes in Connectors](images/obsidian.png)](images/obsidian.png)

### Receive Clips from Web Extension or MarginNote 4
[rs-help-keywords]: # "local bridge receiver | web extension | MarginNote | receive clips | bridge | excerpt package"

"Settings & Connectors" → "Connectors" → Enable the local bridge receiver → Enter the URL and Token in your sender client → Push a demo article or excerpt → Verify it in DSH Library and Highlight Cards.

The sender must be able to reach the loopback address. MarginNote 4 pushes are initiated from the installed MarginNote sender.

[![Shared local loopback bridge for Web Extension and MarginNote 4 with token masked](images/bridge.png)](images/bridge.png)

### Sync with Dida365 or TickTick
[rs-help-keywords]: # "Dida365 | TickTick | todo sync | Pull Completion Status Now | OpenAPI Access Token"

"Settings & Connectors" → "Connectors" → Enable TickTick / Dida365 → Choose server region, paste Token → "Fetch My Lists" → Pick a target list and save.

Sync manually from Reading Todos or enable automatic pushing. Click "Pull Completion Status Now" to sync remote check-offs back. Screenshot verifies the settings entry only.

[![TickTick / Dida365 connection, target list, and sync options](images/ticktick.png)](images/ticktick.png)

### View Version & Contact Links
[rs-help-keywords]: # "About & Contact | plugin version | support links | contact | version | Afdian | sponsor | license"

"Settings & Connectors" → "About & Contact" → Check the plugin version and license, or open feedback, social media, and creator support links.

[![About & Contact settings page](images/about.png)](images/about.png)
