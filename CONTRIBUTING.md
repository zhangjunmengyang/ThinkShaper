# Contributing

Use Node.js 24 and npm. The distributed CLI targets Node.js 22+. The repository includes the built Skill so a sparse checkout can run without a package manager.

## First run

```sh
npm ci --ignore-scripts
npm run dev
```

Open the private link in your terminal. The demo runs a built snapshot against `.cache/demo/project.thinkshaper`. Run `npm run dev` again after editing the source and reload. Use `npm run demo:stop` to stop the demo. To see a CLI response, run `npm run project -- context --project .cache/demo --session demo`.

## Checks

```sh
npx playwright install chromium webkit
npm run format:check
npm test
npm run test:webkit
```

Browser tests default to Google Chrome. If using Playwright's Chromium, set `THINKSHAPER_CHROME=chromium` in your shell before the test commands. Linux machines may need `npx playwright install --with-deps chromium webkit`.

| Command | Scope |
| --- | --- |
| `npm run test:unit` | Document and view invariants, architecture, merge behavior and viewport geometry |
| `node --test tests/portable.mjs` | Standalone install inside a temporary home and a separate Unicode project, no development packages needed |
| `npm run test:runtime` | Disk access, worker conversions and guarded source updates |
| `npm run test:browser` | Complete browser suite, including a simulated Orca document session |
| `npm run test:webkit` | Cross-engine selection, gestures and editing |
| `npm run bench` | Rebuild, then measure large boards, trees, long documents and reader transitions |

Run `npm run build` before focused runtime or browser tests. `npm test` already does this. To isolate one browser case, run `node --test --test-name-pattern="continuous editing" tests/browser/selection-edit.test.mjs`.

## Review

- Use the [extension guide](docs/architecture.md) to locate the owner of a change. Keep patches focused. Explain what the user can do, show a minimal reproduction, and add a regression test.
- Use synthetic data. Leave local state, private URLs and project files out of logs and fixtures.
- Run `npm run format` to apply the repository style. Include regenerated Skill files when the source changes. The generated directories are marked in `.gitattributes` for easier review.
- For rendering or gesture changes, run the benchmark on an idle machine. Include the OS, browser, card count, mounted count and p95 frame intervals. The thresholds in [bench.mjs](tests/performance/bench.mjs) are local regression checks. CI timing varies by runner.

## Build a distribution

Keep the root and Skill package versions, plugin manifests, npm lockfile and macOS plist aligned. Run `npm run package` on a machine with Chrome or set the browser environment variable above. This runs the suite and benchmark before writing to `release/`.

| Artifact | Contents |
| --- | --- |
| `thinkshaper-skill.zip` | CLI, web editor, schema and agent instructions |
| `thinkshaper-canvas-<version>.tgz` | Standalone local npm package with a `thinkshaper` executable |
| `thinkshaper-orca.zip` | Native custom editor |
| `thinkshaper-example.zip` | Sample index and all its references |
| `thinkshaper-<arch>-mac.zip` | On macOS with Xcode command line tools, an ad hoc signed file opener for the build machine's architecture |

Test an unpacked copy with a separate `CODEX_HOME`, `THINKSHAPER_STATE_DIR` and project directory. Check `doctor`, `open`, `context` and `stop`. Packaging is local and performs no publication.
