import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { locateClient } from './agent/local-agents.mjs'

// Ask the user's Codex for its effective catalog. Walking the plugin cache
// directly would also surface disabled skills and obsolete plugin versions.
export async function queryCodex(command, cwd = homedir()) {
  const child = spawn(
    command,
    ['-c', 'features.daemon_auto_start=false', 'app-server'],
    {
      cwd,
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 10000,
      killSignal: 'SIGKILL',
    },
  )
  const lines = createInterface({ input: child.stdout })
  const send = (message) => child.stdin.write(JSON.stringify(message) + '\n')
  const stop = () => lines.close()
  child.on('error', stop)
  child.stdin.on('error', stop)
  const remotePlugins = new Set()
  let requestId = 2
  let timer
  function requestSkills() {
    clearTimeout(timer)
    send({
      id: ++requestId,
      method: 'skills/list',
      params: { cwds: [cwd], forceReload: true },
    })
  }
  try {
    send({
      id: 1,
      method: 'initialize',
      params: {
        clientInfo: { name: 'thinkshaper', version: '0.1.0' },
        capabilities: { experimentalApi: true },
      },
    })
    for await (const line of lines) {
      const message = JSON.parse(line)
      if (message.id === 1) {
        if (message.error) break
        send({ method: 'initialized' })
        // This populates remote plugin metadata before skills/list. Older
        // clients can reject it or stall without blocking personal skills.
        send({ id: 2, method: 'plugin/installed', params: { cwds: [cwd] } })
        timer = setTimeout(requestSkills, 5500)
      } else if (message.id === 2) {
        for (const market of message.result?.marketplaces ?? []) {
          for (const plugin of market.plugins ?? []) {
            if (plugin.remotePluginId && plugin.installed && plugin.enabled)
              remotePlugins.add(plugin.id)
          }
        }
        if (requestId === 2) requestSkills()
      } else if (message.id === requestId) {
        const skills = message.result?.data?.[0]?.skills
        if (!Array.isArray(skills)) break
        // Codex can acknowledge plugin/installed before it has indexed
        // remote skills. Some plugins only provide tools, so bound the wait.
        if (
          !remotePlugins.size ||
          skills.some((s) => remotePlugins.has(s.pluginId)) ||
          requestId >= 5
        )
          return skills
        await delay(requestId === 3 ? 500 : 1000)
        requestSkills()
      }
    }
    throw Error('Codex 未返回技能列表')
  } finally {
    clearTimeout(timer)
    lines.close()
    child.stdin.end()
    child.kill()
  }
}

export async function discoverCodex() {
  const command = await locateClient('codex', { preferDesktop: true })
  if (!command) return []
  return queryCodex(command)
}

async function candidate(skill) {
  if (
    !skill ||
    skill.enabled === false ||
    skill.scope === 'system' ||
    typeof skill.name !== 'string' ||
    !skill.name.trim() ||
    typeof skill.path !== 'string' ||
    !isAbsolute(skill.path) ||
    basename(skill.path) !== 'SKILL.md' ||
    skill.path.split(sep).includes('.system')
  )
    return
  const file = await realpath(skill.path)
  if (basename(file) !== 'SKILL.md' || file.split(sep).includes('.system'))
    return
  const info = await stat(file)
  if (!info.isFile() || info.size > 128 * 1024) return
  const plugin = skill.pluginId || skill.name.includes(':')
  return {
    root: dirname(file),
    name: skill.name,
    title: skill.interface?.displayName?.trim() || skill.name.split(':').at(-1),
    description:
      skill.description?.trim() || skill.shortDescription?.trim() || '',
    builtin: false,
    group: plugin ? 'codexPlugin' : 'codex',
  }
}

export async function codexEntries(skills) {
  const rows = await Promise.all(
    skills.map((skill) => candidate(skill).catch(() => null)),
  )
  const results = []
  const roots = new Set()
  const byName = new Map()
  const digest = async (row) =>
    createHash('sha256')
      .update(await readFile(join(row.root, 'SKILL.md')))
      .digest('hex')
  for (const row of rows) {
    if (!row || roots.has(row.root)) continue
    roots.add(row.root)
    const prior = byName.get(row.name)
    if (!prior) {
      byName.set(row.name, { row })
    } else {
      // Two installs may share a name but teach different operations.
      prior.hashes ??= new Set([await digest(prior.row).catch(() => null)])
      const hash = await digest(row).catch(() => null)
      if (hash && prior.hashes.has(hash)) continue
      prior.hashes.add(hash)
    }
    results.push(row)
  }
  return results
}
