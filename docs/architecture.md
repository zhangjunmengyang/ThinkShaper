# How ThinkShaper fits together

One project file is shared by the canvas and the command line. The host owns persistence. A rendered card can represent an embedded note, a linked source or a projection of a tree.

```mermaid
flowchart LR
  Agent[Agent with Skill] --> CLI[CLI]
  Editor[React editor] --> Adapter[Host transport]
  Adapter -->|local| Server[Loopback server]
  Adapter -->|native| Orca[Orca document session]
  CLI --> Store[Project store]
  Server --> Store
  Store --> Core[Document and projections]
  Orca --> Core
  Store --> Disk[(Index and linked files)]
  Server --> Worker[Conversion worker]
  CLI --> Worker
  Worker --> Formats[Format adapters]
```

## Source boundaries

| Layer | Owns | Allowed project imports |
| --- | --- | --- |
| [core](../src/core) | File invariants, patch semantics, Markdown projections, resource descriptors, JSON Canvas | Core only. No runtime packages |
| [formats](../src/formats) | Third-party archive and diagram conversion | Core |
| [cli](../src/cli) | Commands, file access, local sessions, server, installer and worker lifecycle | Core. The build injects the converter bundle into the worker |
| [hosts](../src/hosts) | Request types, transport adapters and native merge behavior | Core |
| [editor](../src/editor) | Application state, canvas, readers and editing | Core and hosts |

[Architecture tests](../tests/unit/architecture.mjs) enforce source import directions and check schema kinds and package versions. Browser and CLI share the same model. The editor has no direct disk access.

## Follow one edit

1. [use-project.ts](../src/editor/app/use-project.ts) holds the current snapshot. A document edit generates a patch with the snapshot etag. A referenced Markdown edit also carries the source tag.
2. The [transport](../src/hosts/protocol.ts) routes a mutation to the selected adapter. The local adapter calls the loopback server. The native adapter negotiates the host document session.
3. [views.mjs](../src/core/views.mjs) projects Markdown into the board. [outline.mjs](../src/core/outline.mjs) tracks the source structure, including the lines that should survive a tree edit. [document.mjs](../src/core/document.mjs) validates the resulting board.
4. The local [project store](../src/cli/project.mjs) checks versions before writing and keeps undo data outside the project. Conflicting source edits must be reconciled before retrying. Native sessions use [merge.ts](../src/hosts/merge.ts) to preserve divergent text.
5. The panel reports its page, selected IDs, edge or quoted passage separately. An agent can re-read these with `context`. Session selections never belong in the shared JSON document.

## Extend a preview

As an example, adding an audio extension supported by the target browser starts with a row in [resources.mjs](../src/core/resources.mjs).

```js
['audio', 'audio/ogg', ['ogg'], true],
```

The fields are renderer, MIME type, suffixes and whether to keep a live media surface. The local server and browser use that row. Duplicate suffixes fail during module initialization. Unknown extensions use the plain-text fallback with size and binary checks.

For a new **renderer**, add a component to the typed [renderer table](../src/editor/resources/renderers.tsx). The key union comes from the resource catalog. Handle both preview and full views, provide an accessible label and leave pointer gestures to the canvas while previewing. Keep HTML isolated in its sandbox. Add catalog cases in [canvas.mjs](../tests/unit/canvas.mjs) and exercise the actual resource through the local panel in [browser tests](../tests/browser).

For an **importer**, identify a trusted format by explicit import or a supported extension in [outline.mjs](../src/core/outline.mjs). Decode it inside [convert.mjs](../src/formats/convert.mjs) through the worker. Test invalid inputs, size limits, branch ordering and source preservation. A converted third-party diagram is an editable copy. Linked Markdown uses the separate bidirectional projection path.

## Add a host

Implement [Transport](../src/hosts/protocol.ts) alongside [local.ts](../src/hosts/local.ts) and [orca.ts](../src/hosts/orca.ts). Select it in [hosts/index.ts](../src/hosts/index.ts). Expose only supported capabilities. Keep subscriptions, undo and pending writes scoped to the document. Test a read-only session, an external replacement while editing, and the state after disconnect. Native Orca has neither project file access nor live selection. A local panel in an Orca split supports both.

## Keep motion cheap

The [camera](../src/editor/canvas/camera.ts) handles frame-by-frame motion. [Navigation state](../src/editor/canvas/navigation.ts) belongs to an editor instance. The [spatial index](../src/editor/canvas/spatial-index.ts) orders cards by their top edge. [use-viewport.ts](../src/editor/canvas/use-viewport.ts) selects intersecting rows, keeps active edits mounted, limits media surfaces and draws a dense overview. Expensive resource loading belongs in a reader. Run `npm run bench` when changes affect this path.

## Distribution

[scripts/build.mjs](../scripts/build.mjs) creates the web entry, shared Node ESM chunks, isolated converter and notices under [the Skill](../plugins/thinkshaper/skills/thinkshaper). Keep that directory self-contained. [scripts/package.mjs](../scripts/package.mjs) assembles the host-specific bundles. See [CONTRIBUTING.md](../CONTRIBUTING.md) for commands and verification.
