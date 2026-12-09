import http from 'node:http'
import https from 'node:https'
import { lookup } from 'node:dns/promises'
import ipaddr from 'ipaddr.js'
import { parseHTML } from 'linkedom'
import { Readability } from '@mozilla/readability'

export function sourceURL(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw Error('请输入完整的网页链接')
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error('只支持 HTTP 或 HTTPS 网页链接')
  return url
}

async function publicPage(
  url,
  signal,
  redirects = 0,
  accept = 'text/html,text/plain;q=0.8',
) {
  if (url.port || redirects > 5) throw Error('无法提取这个地址的正文')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const records = await lookup(host, { all: true })
  if (
    !records.length ||
    records.some(({ address }) => ipaddr.process(address).range() !== 'unicast')
  )
    throw Error('只能提取公开网页')
  const { address, family } = records.find((r) => r.family === 4) ?? records[0]
  const transport = url.protocol === 'https:' ? https : http
  const response = await new Promise((resolve, reject) => {
    transport
      .get(
        url,
        {
          signal,
          agent: false,
          autoSelectFamily: false,
          lookup: (_host, opts, cb) =>
            opts.all
              ? cb(null, [{ address, family }])
              : cb(null, address, family),
          headers: {
            accept,
            'user-agent': 'ThinkShaper/0.1',
            'accept-encoding': 'identity',
          },
        },
        resolve,
      )
      .on('error', reject)
  })
  const code = response.statusCode
  if ([301, 302, 303, 307, 308].includes(code) && response.headers.location) {
    response.destroy()
    return publicPage(
      sourceURL(new URL(response.headers.location, url).href),
      signal,
      redirects + 1,
      accept,
    )
  }
  if (code !== 200) {
    response.destroy()
    throw Error('网站未提供公开正文，可以保存链接或粘贴原文')
  }
  if (
    !/text\/|markdown|json|xhtml/i.test(response.headers['content-type'] || '')
  ) {
    response.destroy()
    throw Error('该链接指向文件，请使用文件导入')
  }
  const bytes = []
  let size = 0
  for await (const chunk of response) {
    size += chunk.length
    if (size > 4 * 1024 * 1024) throw Error('网页过大，请粘贴相关段落')
    bytes.push(chunk)
  }
  return {
    body: Buffer.concat(bytes).toString('utf8'),
    type: response.headers['content-type'],
  }
}

export async function readLink(value) {
  const url = sourceURL(value)
  const repo =
    url.hostname === 'github.com' &&
    /^\/([\w.-]+)\/([\w.-]+)\/?$/.exec(url.pathname)
  const signal = AbortSignal.timeout(18000)
  if (repo) {
    const result = await publicPage(
      new URL(
        'https://api.github.com/repos/' + repo[1] + '/' + repo[2] + '/readme',
      ),
      signal,
      0,
      'application/vnd.github.raw+json',
    )
    return { title: repo[1] + '/' + repo[2], knowledge: result.body }
  }
  const page = await publicPage(url, signal)
  if (/text\/plain|text\/markdown/i.test(page.type))
    return { title: url.hostname, knowledge: page.body.trim() }
  const { document } = parseHTML(page.body)
  const article = new Readability(document, { maxElemsToParse: 65000 }).parse()
  if (!article?.content) throw Error('未能读取正文，可以保留链接或粘贴原文')
  const root = parseHTML('<html><body>' + article.content + '</body></html>')
    .document.body
  for (const node of root.querySelectorAll(
    'br,p,li,pre,h1,h2,h3,h4,blockquote,section',
  ))
    node.append('\n\n')
  const knowledge = root.textContent
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (knowledge.length < 24) throw Error('页面正文过少，可以保留链接或粘贴原文')
  return { title: article.title || url.hostname, knowledge }
}
