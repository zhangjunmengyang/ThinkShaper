import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { visit } from 'unist-util-visit'

const reader = unified().use(remarkParse)
export function needsMarkdownSource(value: string) {
  if (!/[<\[]/.test(value)) return false
  let literal = false
  visit(reader.parse(value), node => {
    if (node.type === 'html' || node.type === 'definition') literal = true
  })
  return literal
}
