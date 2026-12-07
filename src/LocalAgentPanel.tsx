import { ChevronLeft, Terminal, Copy } from 'lucide-react'
import type { LocalAgent } from './use-local-agent'

export function LocalAgentPanel({
  agent,
  close,
}: {
  agent: LocalAgent
  close: () => void
}) {
  const { link } = agent
  return (
    <section className="local-agent-panel" aria-label="本机 Agent">
      <div className="local-agent-heading">
        <strong>在本机 Agent 中继续</strong>
        <button className="icon small" onClick={close} title="返回画布对话">
          <ChevronLeft />
        </button>
      </div>
      {link ? (
        <>
          <p>{link.client.name} 可以读写当前画布。使用期间请保持画布打开。</p>
          {link.command ? (
            <>
              <textarea
                readOnly
                aria-label="本机启动命令"
                value={link.command}
                onFocus={(e) => e.target.select()}
              />
              <div className="local-agent-actions">
                {link.desktop && (
                  <button onClick={agent.launch}>
                    <Terminal size={14} />
                    打开终端
                  </button>
                )}
                <button onClick={agent.copy}>
                  <Copy size={14} />
                  复制启动命令
                </button>
                <button onClick={agent.disconnect}>断开</button>
              </div>
            </>
          ) : (
            <p>正在连接画布…</p>
          )}
        </>
      ) : (
        <>
          <p>在官方客户端使用自己的账号。操作结果会回到这张画布。</p>
          {agent.clients.map((c) => (
            <button
              key={c.id}
              className="local-agent-row"
              onClick={() => agent.connect(c)}
            >
              <span>{c.name}</span>
              <small>
                {c.status === 'missing'
                  ? '需安装 CLI'
                  : c.status === 'login'
                    ? '需在客户端登录'
                    : '已用订阅登录'}
              </small>
            </button>
          ))}
          {!agent.clients.length && (
            <button onClick={agent.refresh}>重新检测</button>
          )}
        </>
      )}
      {agent.notice && <p role="status">{agent.notice}</p>}
    </section>
  )
}
