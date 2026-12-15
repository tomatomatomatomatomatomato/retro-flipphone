import { useEffect, useRef, useState, type ReactNode } from 'react'
import { advance, field, flap, newFlight, stepSeconds } from '../domain/eggBird'
import { syncBest } from '../services/gameService'
import { paintFlight } from './eggBirdArt'
import './EggGame.css'

type Phase = 'ready' | 'playing' | 'over'
interface Props {
  number?: string
  model: string
  renderPhone: (screen: ReactNode) => ReactNode
  exit: () => void
}

export function EggGame({ number, model, renderPhone, exit }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const flight = useRef(newFlight())
  const [phase, setPhase] = useState<Phase>('ready')
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(0)
  const [status, setStatus] = useState('')
  const confirmed = useRef(0)
  const sequence = useRef(0)

  useEffect(() => {
    if (!number) return
    const id = ++sequence.current
    let cancelled = false
    syncBest(number).then(value => {
      if (cancelled) return
      confirmed.current = Math.max(confirmed.current, value)
      setBest(previous => Math.max(previous, value))
    }).catch(() => {
      if (!cancelled && id === sequence.current) setStatus('기록을 불러오지 못했습니다. 게임은 계속할 수 있어요.')
    })
    return () => { cancelled = true }
  }, [number])

  function start() {
    flight.current = newFlight()
    setScore(0)
    setPhase('playing')
    canvas.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    const ctx = context
    const game = flight.current
    paintFlight(ctx, game, phase)
    if (phase !== 'playing') return

    function finish() {
      setPhase('over')
      setBest(previous => Math.max(previous, game.score))
      if (!number || game.score <= confirmed.current) return
      const id = ++sequence.current
      setStatus('기록 저장 중…')
      // Allow the PUT to finish even if the player leaves the game.
      syncBest(number, game.score).then(value => {
        confirmed.current = Math.max(confirmed.current, value)
        setBest(previous => Math.max(previous, value))
        if (id === sequence.current) setStatus('계정 기록을 확인했습니다.')
      }).catch(() => {
        if (id === sequence.current) setStatus('기록 저장에 실패했습니다. 이번 화면에서만 기록이 유지됩니다.')
      })
    }

    let frame = 0
    let previous = performance.now()
    let elapsed = 0
    function tick(now: number) {
      elapsed += Math.min(.25, Math.max(0, (now - previous) / 1000))
      previous = now
      const before = game.score
      while (elapsed >= stepSeconds && !game.over) {
        advance(game)
        elapsed -= stepSeconds
      }
      if (game.score !== before) setScore(game.score)
      if (game.over) return finish()
      paintFlight(ctx, game, 'playing')
      frame = requestAnimationFrame(tick)
    }
    function key(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      if (!event.repeat) flap(game)
    }
    function visibility() {
      cancelAnimationFrame(frame)
      if (!document.hidden) {
        previous = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    window.addEventListener('keydown', key)
    document.addEventListener('visibilitychange', visibility)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [phase, number])

  const playing = phase === 'playing'
  const action = phase === 'ready' ? '게임 시작' : playing ? '날갯짓' : '다시 시작'
  const act = () => playing ? flap(flight.current) : start()
  const screen = <canvas ref={canvas} width={field} height={field} tabIndex={0}
    aria-label={'알새 게임 화면 · ' + action}
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return
      event.preventDefault()
      act()
    }}
    onKeyDown={event => {
      if (!playing && !event.repeat && (event.code === 'Space' || event.key === 'Enter')) {
        event.preventDefault()
        start()
      }
    }} />

  return <main aria-label="미니게임" className="egg-game">
    <div className="workspace">
      <section className="panel game-phone">
        <div className="panel-heading"><h3>날아라, 알새!</h3><span>{model}</span></div>
        {renderPhone(screen)}
      </section>
      <section className="panel game-info">
        <div className="panel-heading"><h3>{phase === 'over' ? 'GAME OVER' : '미니게임'}</h3><span>01</span></div>
        <div className="game-body">
          <div className="game-points">
            <div>{phase === 'over' ? '이번 점수' : '현재 점수'}<output aria-label="게임 점수">{score}</output></div>
            <div>내 최고 기록<output aria-label="최고 기록">{best}</output></div>
          </div>
          <p><kbd>Space</kbd> 또는 폰 화면을 누르면 알새가 위로 날아요.</p>
          <p>우편함 사이를 통과할 때마다 1점! 하늘 끝과 바닥에 닿지 않게 조심하세요.</p>
          <div className="game-buttons">
            <button className="primary" onClick={act}>{action}</button>
            <button onClick={exit}>게임 나가기</button>
          </div>
          <small role="status">{number ? status || '최고 기록은 계정에 저장됩니다.' : 'Google 로그인 시 최고 기록을 저장할 수 있어요.'}</small>
        </div>
      </section>
    </div>
  </main>
}
