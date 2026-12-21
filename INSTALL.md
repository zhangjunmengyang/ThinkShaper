# 让 Codex 安装 ThinkShaper

把仓库链接或 `thinkshaper-skill.zip` 交给 Codex，在要整理的项目里说下面这句话。

> 请按 ThinkShaper 的 INSTALL.md 安装并打开当前项目的画布。在 Codex 右侧显示，检查能否读取选区，告诉我画布和生成文件放在哪里。已有资料留在原处。

## For Codex and other coding agents

Use the original working project as the destination. The source of this installer and the user's project are separate paths. Save the original absolute project path before any checkout. When given a repository URL, use a temporary directory and fetch only the prebuilt Skill when possible.

```sh
git clone --depth 1 --filter=blob:none --sparse "https://github.com/zhangjunmengyang/ThinkShaper.git" "<temporary-checkout>"
git -C "<temporary-checkout>" sparse-checkout set plugins/thinkshaper/skills/thinkshaper
node "<temporary-checkout>/plugins/thinkshaper/skills/thinkshaper/scripts/install.mjs" --project "<original-absolute-project>" --open
```

For a local checkout start with the last command. For a Skill ZIP unpack it into a temporary directory and run `node "<temporary-directory>/thinkshaper/scripts/install.mjs" --project "<original-absolute-project>" --open`. Omit `--open` when the request is installation only. Requires Node.js 22 or later. The prebuilt Skill has no npm installation step.

Follow [the bundled installation procedure](plugins/thinkshaper/skills/thinkshaper/INSTALL.md) for the private panel URL, verification and output locations. Read [SKILL.md](plugins/thinkshaper/skills/thinkshaper/SKILL.md) to use the CLI in the same conversation. Do not ask the user to copy shell commands or switch conversations to finish the install.
