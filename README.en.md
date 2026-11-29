# ReadingSpace for DeepSeek Harness

Read PDFs, EPUBs, Markdown, and web articles in DSH. Annotate them with links back to the source, or use the panel below a chat reply to search your library, organize excerpts, and set reading reminders.

[Install](#install) · [Quick start](#quick-start) · [Illustrated guide in Chinese](assets/user-guide/guide.zh-CN.md) · [简体中文](README.md)

![ReadingSpace's searchable action catalog below a DSH reply](assets/user-guide/images/chat-catalog-overview.png)

## Install

Find `v0.4.0` on [GitHub Releases](https://github.com/Awaker-OTE/readingspace-dsh/releases) and use the `dsh-readingspace-0.4.0.tgz` asset. The archive includes the reader, chat panels, and illustrated guide.

- DSH Desktop → Plugins → Add plugin → paste the Release asset URL → confirm and enable ReadingSpace.
- DSH Web → install into the profile used by your Web host. The default is `web`. Substitute your profile name if you use a custom one.

```bash
dsh plugin --profile web add https://github.com/Awaker-OTE/readingspace-dsh/releases/download/v0.4.0/dsh-readingspace-0.4.0.tgz
```

Refresh the page or restart if the host requests it. Confirm that `dsh-readingspace` is enabled in Plugins, then open ReadingSpace from the sidebar. See the [package manifest](package.json) for the declared host range. This release was checked on DSH `0.2.2-rc.5`.

If you use the `dshmarket` community market, search for ReadingSpace once the listing appears and check the version and source in the install dialog.

## Quick start

1. Send `RS` in a DSH conversation with a model configured.
2. Open All features (全部功能) → Import PDF (导入 PDF) below the reply. Select a local file or a PDF attached to that turn.
3. Confirm the title and tags → Import into ReadingSpace (导入到 ReadingSpace) → Open in reader (在阅读器中打开).

Type `/rs` to choose an action menu or a preset prompt. You can also ask “How do I import a local PDF in ReadingSpace?” to look up steps and images from the guide in your installed version.

## What you can do

| Task | Workflow |
| --- | --- |
| Collect and read | Import documents and web articles, navigate chapters, and resume reading. Use highlights, underlines, and wavy marks to distinguish claims, evidence, and questions. |
| Work from chat | Search your library, jump to a PDF page, select recent excerpts, or clip the current reply. Review PDF imports and reading reminders before saving. |
| Organize and review | Send excerpts to the staging board or flashcards, create mind maps and reading tasks, or listen to the source text. |
| Keep reading beside chat | Use the companion sidebar and `@` references for books, excerpts, and mind-map nodes, or open the full workbench. |
| Manage your library | Search across spaces and export a full backup. Connect WeRead, Obsidian, TickTick, the browser extension, or MarginNote when needed. |

![ReadingSpace companion sidebar beside a DSH conversation](assets/user-guide/images/companion.png)

The default standalone library is stored locally at `~/.dsh/readingspace`. Settings → AI Models and Prompts → DSH Chat Integration has separate switches for chat aliases, `/rs`, reply panels, and model tool access. AI actions use the model configured in DSH. External sync requires authorization with the selected service.

## Help and feedback

- The [illustrated guide in Chinese](assets/user-guide/guide.zh-CN.md) covers readers, chat actions, sync, backup, and settings.
- Report problems in [GitHub Issues](https://github.com/Awaker-OTE/readingspace-dsh/issues). Include your plugin version, DSH host, steps to reproduce, and observed result. Remove private details from screenshots or logs.

## Development

Run these commands with pnpm and a Node.js version that supports `--experimental-strip-types`.

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run build
```

Use `pnpm run install:dsh` to install your local build into the Desktop and Web profiles, or `node scripts/install-local.mjs desktop` for a single profile. To uninstall, run `node scripts/install-local.mjs --uninstall`.

See the [library and tests](src/core/), [DSH host services](src/host/), and [workbench and readers](src/client/). The plugin provides nine `rs_*` tools, including `rs_help` for the bundled guide and `rs_prepare_action` for interactive forms in replies. See [tool definitions](src/host/tools.ts).

## License

[ReadingSpace Source-Available License](LICENSE) · © 2026 AwakerOTE
