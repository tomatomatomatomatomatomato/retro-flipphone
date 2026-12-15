import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { useCredits } from '../auth/useCredits'
import type { Gift } from '../repositories/creditApiRepository'
import { sendGift } from '../services/creditService'
import './CreditCenter.css'

const labels = { initial: '첫 지급', message: '문자 사용', sent: '선물 발송', received: '선물 수신' }

export function CreditCenter({ number, credits }: { number: string; credits: ReturnType<typeof useCredits> }) {
  const { summary, refresh, update } = credits
  const [recipient, setRecipient] = useState('')
  const [quantity, setQuantity] = useState('')
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const active = useRef<AbortController | null>(null)
  const attempt = useRef<Gift | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (active.current || !summary) return
    const amount = Number(quantity)
    if (!/^[1-9][0-9]{7}$/.test(recipient)) return setNotice('받는 번호는 8자리로 입력해 주세요.')
    if (recipient === number) return setNotice('자신에게 알을 선물할 수 없습니다.')
    if (!/^[1-9][0-9]*$/.test(quantity) || !Number.isSafeInteger(amount))
      return setNotice('선물할 알은 1 이상의 정수로 입력해 주세요.')
    if (amount > summary.balance) return setNotice('보유한 알이 부족하여 선물할 수 없습니다.')
    if (!window.confirm(recipient + '님에게 ' + amount + '알을 선물할까요?')) return
    const controller = new AbortController()
    active.current = controller
    if (attempt.current?.recipientNumber !== recipient || attempt.current.amount !== amount)
      attempt.current = { recipientNumber: recipient, amount, requestId: crypto.randomUUID() }
    setSending(true)
    setNotice('')
    try {
      const result = await sendGift(number, controller.signal, attempt.current)
      if (controller.signal.aborted) return
      update(result)
      attempt.current = null
      setQuantity('')
      setRecipient('')
      setNotice(recipient + '님에게 ' + amount + '알을 선물했습니다.')
    } catch (e) {
      if (!controller.signal.aborted) {
        setNotice(e instanceof Error ? e.message : '선물에 실패했습니다.')
        void refresh()
      }
    } finally {
      active.current = null
      if (!controller.signal.aborted) setSending(false)
    }
  }

  return <section className="panel message-center credit-center">
    <div className="panel-heading"><h3>알 관리</h3><span>내 번호 {number}</span></div>
    <div className="message-content">
      <div className="message-list-heading credit-total">
        <h4>보유 알 <strong>{summary ? summary.balance + '알' : '—'}</strong></h4>
        <button onClick={refresh} disabled={sending}>새로고침</button>
      </div>
      {credits.error && <p role="alert">{credits.error}</p>}
      <form className="message-form" onSubmit={submit}>
        <h4>알 선물하기</h4>
        <label>받는 번호<input inputMode="numeric" maxLength={8} placeholder="8자리 사용자 번호"
          value={recipient} disabled={sending} onChange={e => setRecipient(e.target.value)} /></label>
        <label>선물할 알 수량<input inputMode="numeric" placeholder="1알 이상"
          value={quantity} disabled={sending} onChange={e => setQuantity(e.target.value)} /></label>
        <button className="primary" disabled={!summary || sending}>{sending ? '보내는 중…' : '알 선물하기'}</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      <h4>최근 알 내역 · 10개</h4>
      {summary && !summary.history.length && <p>아직 내역이 없습니다.</p>}
      <ul className="message-list">
        {summary?.history.map(item => {
          const gain = item.kind === 'received' || item.kind === 'initial'
          return <li key={item.id}>
            <div className="message-list-heading">
              <span>{labels[item.kind]} {item.peer}</span>
              <strong className={gain ? 'gain' : 'spent'}>{gain ? '+' : '−'}{item.amount}알</strong>
            </div>
            <time className="message-meta" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('ko-KR')}</time>
          </li>
        })}
      </ul>
    </div>
  </section>
}
