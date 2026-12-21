# Install and open ThinkShaper in Codex

Use this procedure when the user asks to install ThinkShaper or open their project with it. A checkout or the unpacked Skill ZIP is enough. Use the user's project for this workflow.

1. Record the absolute path of **the user's target project** before changing directories. Honor a named project or file. For “this project”, use the original workspace. Resolve ambiguity if there are several targets. Keep the installer in a temporary directory outside the project.
2. This folder contains `SKILL.md` and `scripts/install.mjs`. Verify Node.js 22 or newer. The prebuilt Skill needs no npm install, API key, model runtime or package manager. Run the command below with the actual paths. For installation alone omit `--open`. Omit `--project` as well if no project was requested.

```sh
node "<skill-source>/scripts/install.mjs" --project "<absolute-project-directory>" --open
```

3. Parse stdout as JSON. The installer copies to `$CODEX_HOME/skills/thinkshaper` (default `~/.codex/skills/thinkshaper`). Repeating the same installation is safe. For an explicitly requested update, use `--upgrade` and retain the reported backup. Never replace a development symlink. If the Skill is already installed, run its `doctor` and `open` directly.
4. Use the returned absolute `cli` path immediately, even in the installing conversation. Read `SKILL.md` alongside it. Use the same session for all commands. In Codex Desktop, when `panel.connected` is false, call `open_in_codex` with `placement` set to `right` and browser target URL set to the full private `panel.url`. Reuse a connected panel. Do not put this credential in logs, repository files or screenshots. In a terminal without a panel, provide the private local link to the requester.
5. Run `node "<cli>" context --file "<locations.file>"` and check `panelConnected` before claiming the panel is connected. The first conversation can use the CLI directly. If install was requested alone, use `doctor` with the desired project and leave the canvas unopened.
6. Report the actual canvas file and any new artifacts with clickable paths. Explain how to reopen with “用 ThinkShaper 打开这个项目的画布”. When asked to organize a project, reference the relevant existing files. Leave a newly opened empty project empty unless content was requested.

## Where things go

Use `node "<cli>" paths --project "<absolute-project-directory>"` to obtain actual locations. `--file name.thinkshaper` selects a particular index. The CLI prefers `project.thinkshaper` and reuses a unique existing index. It refuses to guess among multiple indexes.

| JSON field | Meaning |
| --- | --- |
| `file` | Project index. The user's project owns it. |
| `assets` | New generated files, by default `thinkshaper/assets/` relative to the index. |
| `exports` | Suggested location for requested exports, `thinkshaper/exports/`. Use explicit output paths. Browser downloads follow browser settings. |
| `localState` | Local history, panel selection and service details. Keep private. |
| `skill`, `cli` | Installed Skill and its executable script. Never store project files here. |

The above project directories are created only when needed. Existing Markdown, HTML and other resources stay at their original paths. Use `artifact --name report.html --title Report --etag ETAG` with newly generated content on stdin to create a file and index it. This refuses overwrites. Use an `add` file reference for existing resources.

To remove the Skill, stop the local session with `node "<cli>" stop --file "<index>"`, then remove only the installed Skill directory when requested. Project indexes and documents remain usable.
