import type { McpServer, McpTool } from '../types'
import { clip, flat } from './format'

const DESCRIPTION_CHARS = 300

// A server's name as the names of its tools carry it.
const wireName = (name: string) => {
  const plain = name.replace(/[^\w-]/g, '_')

  return name.startsWith('claude.ai ') ? plain.replace(/_+/g, '_').replace(/^_|_$/g, '') : plain
}

export const toolsOf = (listed: readonly { name: string; description: string; mcp: boolean }[]): McpTool[] =>
  listed.flatMap(one => (one.mcp ? [{ name: one.name, description: clip(flat(one.description), DESCRIPTION_CHARS) }] : []))

export type ServerTool = { name: string; description: string; uses: number }
export type ServerEntry = McpServer & { tools: ServerTool[]; uses: number }

// What needs the person first, then what works, then what is waiting to be turned on.
const ORDER: readonly string[] = ['failed', 'connected', 'pending', 'needs-auth', 'disabled']

// Each server with its tools and how often they were called. Tools of a server the
// engine does not list, such as one the host serves, stand under the name they carry.
export const serverEntries = (servers: readonly McpServer[], tools: readonly McpTool[], uses: Readonly<Record<string, number>>): ServerEntry[] => {
  // The longest first: `a__b` is not a tool of `a`.
  const known = servers.map(one => ({ prefix: `mcp__${wireName(one.name)}__`, entry: { ...one, tools: [], uses: 0 } as ServerEntry })).sort((a, b) => b.prefix.length - a.prefix.length)
  for (const { name, description } of tools) {
    let found = known.find(one => name.startsWith(one.prefix))
    if (found === undefined) {
      const server = /^mcp__(.+?)__./.exec(name)?.[1]
      if (server === undefined) continue
      found = { prefix: `mcp__${server}__`, entry: { name: server, scope: '', state: 'connected', tools: [], uses: 0 } }
      known.push(found)
    }
    const count = uses[name] ?? 0
    found.entry.tools.push({ name: name.slice(found.prefix.length), description, uses: count })
    found.entry.uses += count
  }

  return known.map(one => one.entry).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name))
}
