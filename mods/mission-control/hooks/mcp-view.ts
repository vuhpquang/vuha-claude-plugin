// The MCP servers of the Skills tab: which are connected, and what each one offers.
import type { McpServer, View } from '../types'
import { line, seg } from './format'
import type { Seg, Tone } from './format'
import { serverEntries } from './mcp'
import type { ServerEntry } from './mcp'
import { button, listRows, note, pager, section, text, withButton } from './rows'
import type { Row } from './rows'
import type { Model } from './view'

const STATE: Record<McpServer['state'], { word: string; tone: Tone }> = {
  connected: { word: 'đã kết nối', tone: 'dim' },
  pending: { word: 'đang kết nối', tone: 'run' },
  failed: { word: 'lỗi kết nối', tone: 'bad' },
  'needs-auth': { word: 'cần đăng nhập', tone: 'warn' },
  disabled: { word: 'đang tắt', tone: 'dim' },
}

export const isMcpShown = (view: View) => view.tab === 'skills' && view.skills === 'mcp'

export const mcpWord = (servers: readonly McpServer[]) => {
  const failed = servers.filter(one => one.state === 'failed').length

  return failed > 0 ? `MCP · ${failed} lỗi` : 'MCP'
}

const times = (uses: number): Seg[] => (uses > 0 ? [seg(`${uses} lần`, 'info')] : [])

// One drawing holds only so much: a server may have hundreds of tools. The page
// is part of the open row's key.
const PAGE = 90
const pagesOf = (one: ServerEntry) => Math.max(1, Math.ceil(one.tools.length / PAGE))
const keyOf = (one: ServerEntry, page: number) => `mcp:${one.name}${page === 0 ? '' : `#${page}`}`
const pageOf = (one: ServerEntry, open: string) => Math.max(0, Array.from({ length: pagesOf(one) }, (_, at) => keyOf(one, at)).indexOf(open))

const detail = (one: ServerEntry, page: number, columns: number): Row[] => {
  const { word, tone } = STATE[one.state]
  const about = [seg('    '), seg(word, tone), ...(one.scope === '' ? [] : [seg(` · nguồn: ${one.scope === 'claudeai' ? 'claude.ai' : one.scope}`, 'dim')])]
  // Until the person signs in, the only tools are the ones that ask for it.
  if (one.state !== 'connected') return [withButton(about, button('/mcp', { kind: 'fill', text: '/mcp ' }, `mcp-open-${one.name}`), columns)]

  return [
    text(line(about, columns)),
    ...one.tools.slice(page * PAGE, (page + 1) * PAGE).map(tool => text(line([seg(`    ${tool.name}  `), seg(tool.description, 'dim')], columns, times(tool.uses)))),
    ...pager(page, pagesOf(one), columns, to => ({ open: keyOf(one, to) })),
  ]
}

export const mcpRows = (model: Model, columns: number): Row[] => {
  const entries = serverEntries(model.servers, model.mcpTools ?? [], model.mcpUses)
  const count = (state: McpServer['state'], word: string) => {
    const found = entries.filter(one => one.state === state).length

    return found > 0 ? [`${found} ${word}`] : []
  }

  return section(
    'MCP',
    [...count('failed', 'lỗi'), ...count('connected', 'kết nối'), ...count('needs-auth', 'cần đăng nhập')].join(' · '),
    columns,
    entries.length === 0
      ? note('Session này không có MCP server nào.', columns)
      : listRows(
          entries.map(one => ({ ...one, key: keyOf(one, pageOf(one, model.view.open)) })),
          columns,
          model.view.open,
          one =>
            one.state === 'connected'
              ? [...times(one.uses), seg(`${one.uses > 0 ? ' · ' : ''}${model.mcpTools === null ? '…' : `${one.tools.length} tool`}`, 'dim')]
              : [seg(STATE[one.state].word, STATE[one.state].tone)],
          one => detail(one, pageOf(one, model.view.open), columns),
        ),
  )
}
