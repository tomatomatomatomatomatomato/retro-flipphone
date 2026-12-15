import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Mailbox, Message } from '../repositories/messageApiRepository'
import { loadMessages, messageLimit, sendMessage } from '../services/messageService'
import './MessageCenter.css'
import type { useCredits } from '../auth/useCredits'

type Props = { userNumber: string; credits: ReturnType<typeof useCredits> }

const sections = { inbox: '받은 문자', outbox: '보낸 문자', compose: '문자 작성' } as const
type Section = keyof typeof sections

export function MessageCenter({ userNumber, credits }: Props) {
  const [section, setSection] = useState<Section>('inbox')
  const [sent, setSent] = useState(false)
  const [replyTo, setReplyTo] = useState('')

  return (
    <section className="panel message-center" aria-label="문자함 메뉴">
      <div className="panel-heading"><h3>문자함</h3><span>내 번호 {userNumber}</span></div>
      <div className="message-tabs" aria-label="문자함 보기" role="group">
        {(Object.keys(sections) as Section[]).map((value) => (
          <button key={value} aria-pressed={section === value} onClick={() => {
            setReplyTo('')
            setSection(value)
            setSent(false)
          }}>
            {sections[value]}
          </button>
        ))}
      </div>
      {sent && <p className="message-status" role="status">문자를 보냈습니다.</p>}
      {section === 'compose'
        ? <Compose initialRecipient={replyTo} userNumber={userNumber} credits={credits} onSent={() => {
            setSent(true)
            setSection('outbox')
          }} />
        : <MessageList key={section} userNumber={userNumber} mailbox={section} onReply={(number) => {
            setReplyTo(number)
            setSection('compose')
          }} />}
    </section>
  )
}

function MessageList({ userNumber, mailbox, onReply }: {
  userNumber: string; mailbox: Mailbox; onReply: (number: string) => void
}) {
  const [result, setResult] = useState<{ messages: Message[] } | { error: string } | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const messages = await loadMessages(userNumber, mailbox, controller.signal)
        if (!controller.signal.aborted) setResult({ messages })
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ error: error instanceof Error ? error.message : '문자를 불러오지 못했습니다.' })
      }
    }
    void load()
    return () => controller.abort()
  }, [userNumber, mailbox, reload])

  return (
    <div className="message-content">
      <div className="message-list-heading">
        <h4>{sections[mailbox]} · 최근 10개</h4>
        <button type="button" disabled={!result} onClick={() => {
          setResult(null)
          setReload((value) => value + 1)
        }}>새로고침</button>
      </div>
      {!result && <p role="status">문자를 불러오고 있습니다.</p>}
      {result && 'error' in result && <p role="alert">{result.error}</p>}
      {result && 'messages' in result && (result.messages.length === 0
        ? <p>아직 {sections[mailbox]}가 없습니다.</p>
        : <ul className="message-list">
            {result.messages.map((message) => (
              <li key={message.id}>
                <div className="message-meta">
                  <span>보낸 번호 {message.senderNumber}</span>
                  <span>받는 번호 {message.recipientNumber}</span>
                  <time dateTime={message.sentAt}>{new Date(message.sentAt).toLocaleString('ko-KR')}</time>
                  {mailbox === 'inbox' && (
                    <button type="button" onClick={() => onReply(message.senderNumber)}>답장</button>
                  )}
                </div>
                <p>{message.content}</p>
              </li>
            ))}
          </ul>)}
    </div>
  )
}

function Compose({ userNumber, credits, initialRecipient, onSent }: Props & {
  initialRecipient: string; onSent: () => void
}) {
  const { summary } = credits
  const insufficient = summary && summary.balance < summary.messageCost
  const attempt = useRef<{ recipient: string; content: string; id: string } | null>(null)
  const [recipient, setRecipient] = useState(initialRecipient)
  const [content, setContent] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!summary || insufficient || active.current || !/^[1-9][0-9]{7}$/.test(recipient) || !content.trim()) return
    if (attempt.current?.recipient !== recipient || attempt.current.content !== content)
      attempt.current = { recipient, content, id: crypto.randomUUID() }
    const controller = new AbortController()
    active.current = controller
    setSending(true)
    setError('')
    try {
      const result = await sendMessage(userNumber, recipient, content, attempt.current.id, controller.signal)
      if (!controller.signal.aborted) {
        credits.update(result)
        onSent()
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : '문자를 보내지 못했습니다.')
        void credits.refresh()
      }
    } finally {
      active.current = null
      if (!controller.signal.aborted) setSending(false)
    }
  }

  return (
    <form className="message-content message-form" onSubmit={submit}>
      {summary && <p>보유 알 {summary.balance}알 · 문자 전송 비용 {summary.messageCost}알</p>}
      {credits.error && <p role="alert">{credits.error} <button type="button" onClick={credits.refresh}>다시 조회</button></p>}
      {insufficient && <p role="alert">보유한 알이 부족하여 문자를 보낼 수 없습니다.</p>}
      <label>
        받는 번호
        <input inputMode="numeric" pattern="[1-9][0-9]{7}" maxLength={8} required
          placeholder="8자리 사용자 번호" value={recipient} disabled={sending}
          onChange={(event) => setRecipient(event.target.value)} />
      </label>
      <label>
        문자 내용
        <textarea rows={5} required value={content} disabled={sending}
          onChange={(event) => setContent(Array.from(event.target.value).slice(0, messageLimit).join(''))} />
      </label>
      <output aria-label="문자 글자 수">{Array.from(content).length} / {messageLimit}자</output>
      {error && !insufficient && <p role="alert">{error}</p>}
      <button className="primary" disabled={!summary || insufficient || sending || !/^[1-9][0-9]{7}$/.test(recipient) || !content.trim()}>
        {sending ? '전송 중…' : '문자 보내기'}
      </button>
    </form>
  )
}
