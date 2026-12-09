import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import tailwindcss from '@tailwindcss/postcss'

// The canvas and its editors have their own resets. Keep the registry's
// preflight, theme and utilities local, including floating Radix menus.
export function chatStyle() {
  const theme = '/src/assistant-ui/theme.css'
  const compiler = postcss([tailwindcss({ optimize: false })])
  return {
    name: 'assistant-ui-styles',
    enforce: 'pre',
    generateBundle() {
      const notices = ['NOTICE', 'LICENSE', 'ui/LICENSE'].map((name) =>
        readFileSync(new URL('../src/assistant-ui/' + name, import.meta.url), 'utf8'),
      )
      this.emitFile({ type: 'asset', fileName: 'licenses/chat.txt', source: notices.join('\n') })
    },
    async transform(css, id) {
      if (!id.endsWith(theme)) return
      const { root, messages } = await compiler.process(css, { from: id })
      for (const m of messages) {
        if (m.type === 'dependency') this.addWatchFile(m.file)
      }
      const scope = ':is(.ts-chat, [data-radix-popper-content-wrapper]:has(.ts-chat-portal))'
      root.walkRules((rule) => {
        for (let p = rule.parent; p; p = p.parent) {
          if (p.type === 'rule' || p.name === 'keyframes') return
        }
        rule.selectors = rule.selectors.map((selector) =>
          [':root', ':host', 'html'].includes(selector) ? scope : scope + ' ' + selector,
        )
      })
      return { code: root.toString(), map: null }
    },
    handleHotUpdate({ file, server, modules }) {
      if (
        !file.endsWith('.tsx') ||
        !/\/src\/(assistant-ui\/|AgentThread|ChatModelPicker|Conversation)/.test(file)
      )
        return
      const styles = server.moduleGraph.getModulesByFile(server.config.root + theme)
      if (styles) return [...modules, ...styles]
    },
  }
}
