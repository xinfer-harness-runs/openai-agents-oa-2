import { useEffect, useRef, useState } from 'react'
import type { State } from '../table.js'
import { rank, rankValue, hint } from '../rules/cards.js'
import { tributeChoices, type Action } from '../rules/game.js'
import type { Translate } from './guide.js'

import {VoiceControls} from './voice.js'

const symbols: Record<string, string> = { H: '♥', D: '♦', C: '♣', S: '♠' }
const suits: Record<string, [string, string]> = {
  H: ['hearts', '红桃'],
  D: ['diamonds', '方块'],
  C: ['clubs', '梅花'],
  S: ['spades', '黑桃'],
}
function cardName(card: string, t: Translate) {
  if (card === 'BJ') return t('big joker', '大王')
  if (card === 'SJ') return t('small joker', '小王')
  const r = rank(card),
    s = suits[card.slice(-1)]
  const full: Record<string, string> = {
    A: 'ace',
    K: 'king',
    Q: 'queen',
    J: 'jack',
  }
  return t((full[r] ?? r) + ' of ' + s[0], s[1] + r)
}
function Face({ card }: { card: string }) {
  const joker = card.endsWith('J')
  return (
    <span
      className={
        'face ' +
        (joker ? 'joker ' : '') +
        (card === 'BJ' || /[HD]$/.test(card) ? 'red' : 'black')
      }
    >
      <b>{joker ? 'JOKER' : rank(card)}</b>
      <span>{joker ? '★' : symbols[card.slice(-1)]}</span>
    </span>
  )
}
function relation(seat: number, me: number, t: Translate) {
  const names = [
    t('you', '我'),
    t('next opponent', '下家'),
    t('partner', '对家'),
    t('previous opponent', '上家'),
  ]
  return names[(seat - me + 4) % 4]
}
function TributeText({ state: s, t }: { state: State; t: Translate }) {
  const tr = s.tribute!
  const who = (seat: number) => relation(seat, s.seat, t)
  const card = (c: string) => cardName(c, t)
  const lines: string[] = []
  if (tr.refused)
    lines.push(
      t(
        'Tribute refused. The givers hold both big jokers.',
        '抗贡。进贡方持有两张大王。',
      ),
    )
  else if (tr.exchanges.length)
    for (const e of tr.exchanges) {
      lines.push(
        t(
          who(e.from) + ' gave ' + who(e.to) + ' the ' + card(e.card) + '.',
          who(e.from) + '向' + who(e.to) + '进贡了' + card(e.card) + '。',
        ),
      )
      if (e.returned)
        lines.push(
          t(
            who(e.to) + ' returned the ' + card(e.returned) + '.',
            who(e.to) + '还贡了' + card(e.returned) + '。',
          ),
        )
    }
  else {
    const givers = tr.givers.map(who).join(t(' and ', '和'))
    const receivers = s
      .lastFinished!.slice(0, tr.givers.length)
      .map(who)
      .join(t(' and ', '和'))
    lines.push(
      t(
        'Tribute from ' + givers + ' to ' + receivers + '.',
        givers + '向' + receivers + '进贡。',
      ),
    )
    for (const e of s.offers)
      lines.push(
        t(
          who(e.from) + ' offered the ' + card(e.card) + '.',
          who(e.from) + '已给出' + card(e.card) + '。',
        ),
      )
  }
  if (s.pending.includes(s.seat) && s.phase === 'tribute')
    lines.push(t('Give your highest card.', '请进贡最大的牌。'))
  if (s.pending.includes(s.seat) && s.phase === 'returnTribute') {
    const low = tributeChoices(s.hand, s.handLevel!, true).some((c) =>
      /^([2-9]|10)[SHCD]$/.test(c),
    )
    lines.push(
      low
        ? t('Return a card from 2 to 10.', '请还贡一张2到10的牌。')
        : t('Return your lowest card.', '请还贡最小的牌。'),
    )
  }
  const text = lines.map((l) => l[0].toUpperCase() + l.slice(1)).join(' ')
  return (
    <p className="notice" role="status" aria-label={t('tribute', '进贡')}>
      {text}
    </p>
  )
}

type Warning = { event: NonNullable<State['timeout']>; at: number; id: number }
function warningText(w: Warning, s: State, t: Translate) {
  const who = relation(w.event.seat, s.seat, t)
  switch (w.event.action) {
    case 'wait':
      return t(
        'Time is up: the table is waiting for ' + who + ' to lead.',
        '时间到，等待' + who + '领出。',
      )
    case 'play':
      return t('Time is up: '+who+' led the lowest card.', '时间到，'+who+'已领出最小的牌。')
    case 'pass':
      return t('Time is up: ' + who + ' passed.', '时间到，' + who + '已过。')
    case 'tribute':
      return t(
        'Time is up: ' + who + ' gave tribute.',
        '时间到，' + who + '已进贡。',
      )
    default:
      return t(
        'Time is up: ' + who + ' returned tribute.',
        '时间到，' + who + '已还贡。',
      )
  }
}
function tone(ctx: AudioContext | null) {
  if (!ctx || ctx.state === 'closed') return
  const note = ctx.createOscillator(),
    volume = ctx.createGain()
  note.frequency.value = 660
  note.connect(volume)
  volume.connect(ctx.destination)
  volume.gain.setValueAtTime(0.12, ctx.currentTime)
  volume.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28)
  note.start()
  note.stop(ctx.currentTime + 0.3)
}

export function Room({ t }: { t: Translate }) {
  const [s, setState] = useState<State | null>(null),
    [selected, setSelected] = useState<number[]>([])
  const [now, setNow] = useState(Date.now),
    [warnings, setWarnings] = useState<Warning[]>([])
  const [problem, setProblem] = useState(''),
    [connected, setConnected] = useState(false)
  const socket = useRef<WebSocket | null>(null),
    audio = useRef<AudioContext | null>(null)
  useEffect(() => {
    let closed = false,
      retry: ReturnType<typeof setTimeout>,
      lastNotice = -1
    let previous: State | undefined
    let reminder: ReturnType<typeof setInterval>
    function unlock() {
      audio.current ??= new AudioContext()
      void audio.current.resume().catch(() => {})
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    let retryDelay=250
    function connect() {
      const url = new URL('/ws', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      url.search = location.search
      const ws = new WebSocket(url)
      socket.current = ws
      ws.onmessage = (e) => {
        const message = JSON.parse(e.data)
        if (message.type === 'error') {
          setProblem(message.code)
          return
        }
        const state = message as State
        retryDelay=250
        setConnected(true)
        setState(state)
        setProblem('')
        setNow(Date.now())
        if (
          previous?.phase !== state.phase ||
          previous.pending.includes(state.seat) !==
            state.pending.includes(state.seat) ||
          previous.hand.join(' ') !== state.hand.join(' ')
        )
          setSelected([])
        previous = state
        clearInterval(reminder)
        const event = state.timeout
        if (event && state.revision !== lastNotice) {
          lastNotice = state.revision
          setWarnings((old) => [
            ...old.filter((w) => Date.now() - w.at < 3100),
            { event, at: Date.now(), id: state.revision },
          ])
          if (event.seat === state.seat) {
            audio.current ??= new AudioContext()
            tone(audio.current)
          }
        }
        if (event?.action === 'wait' && event.seat === state.seat)
          reminder = setInterval(
            () => tone(audio.current),
            state.clockSeconds * 1000,
          )
      }
      ws.onclose = (e) => {
        if (closed) return
        setConnected(false)
        if (e.code === 1008 || e.code === 4001) setProblem('token')
        else {
          retry = setTimeout(connect, retryDelay*(1+Math.random()))
          retryDelay=Math.min(1500,retryDelay*2)
        }
      }
    }
    connect()
    const tick = setInterval(() => setNow(Date.now()), 200)
    return () => {
      closed = true
      clearInterval(tick)
      clearInterval(reminder)
      clearTimeout(retry)
      socket.current?.close()
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      void audio.current?.close()
    }
  }, [])
  if (!s)
    return (
      <main className="loading">
        {problem === 'token'
          ? t('This seat token is invalid.', '座位凭证无效。')
          : t('Connecting to the table…', '正在连接牌桌…')}
      </main>
    )
  const me = s.seat,
    team = me % 2,
    level = s.handLevel ?? '2',
    mine = s.pending.includes(me)
  const exchange = s.phase === 'tribute' || s.phase === 'returnTribute'
  const allowed = exchange
    ? tributeChoices(s.hand, level, s.phase === 'returnTribute')
    : s.hand
  const hand = s.hand
    .slice()
    .sort(
      (a, b) => rankValue(a, level) - rankValue(b, level) || a.localeCompare(b),
    )
  const deadline = s.deadlines[mine ? me : s.pending[0]]
  const turnText =
    s.phase === 'handOver'
      ? t('Hand over', '本局结束')
      : s.phase === 'matchOver'
        ? t('Match over', '比赛结束')
        : s.phase === 'waiting'
          ? t('Waiting for deal', '等待发牌')
          : mine
            ? t('Your turn', '轮到你出牌')
            : t('Waiting for ', '等待') + relation(s.pending[0], me, t)
  const places = s.played ? s.finished : (s.lastFinished ?? s.finished)
  function send(action: Action) {
    if (socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(JSON.stringify(action))
  }
  function play() {
    if (s!.phase === 'tribute' || s!.phase === 'returnTribute')
      send({ type: s!.phase, card: hand[selected[0]] })
    else send({ type: 'play', cards: selected.map((i) => hand[i]) })
  }
  function suggest() {
    const cards = exchange ? allowed.slice(0, 1) : hint(hand, level, s!.reading)
    const indices: number[] = []
    for (const card of cards)
      indices.push(hand.findIndex((c, i) => c === card && !indices.includes(i)))
    setSelected(indices)
  }
  const received =
    s.tribute?.exchanges.flatMap((e) =>
      e.to === me ? [e.card] : e.from === me && e.returned ? [e.returned] : [],
    ) ?? []
  return (
    <main className="room">
      <div className="score">
        <div>
          <small>{t('Team levels', '双方级别')}</small>
          <div role="status" aria-label={t('levels', '级别')}>
            {t(
              'Your team: ' +
                s.levels[team] +
                '. Other team: ' +
                s.levels[1 - team] +
                '.',
              '我方：' +
                s.levels[team] +
                '。对方：' +
                s.levels[1 - team] +
                '。',
            )}
          </div>
        </div>
        <div className="turn">
          <span role="status" aria-label={t('turn', '回合')}>
            {turnText}
          </span>
          <span role="timer" aria-label={t('time left', '剩余时间')}>
            {deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : '–'}
          </span>
        </div>
      </div>
      <div className="felt">
        <div className="level-stamp" aria-hidden="true">
          <small>{t('Hand level', '本局级牌')}</small>
          <b>{level}</b>
        </div>
        {[0, 1, 2, 3].map((offset) => {
          const seat = (me + offset) % 4,
            name = relation(seat, me, t),
            last = s.lastPlays[seat]
          const before = s.played
            ? []
            : [
                ...s.offers.filter((e) => e.from === seat).map((e) => e.card),
                ...(s.tribute?.exchanges ?? [])
                  .filter((e) => e.to === seat && e.returned)
                  .map((e) => e.returned!),
              ]
          const cards = last && last !== 'pass' ? last.cards : before
          const place = places.indexOf(seat)
          return (
            <section
              key={seat}
              className={
                'seat seat' +
                offset +
                (s.pending.includes(seat) ? ' active' : '')
              }
              aria-label={name}
            >
              <div className="seat-title">
                <i />
                {name}
              </div>
              <div className="count">
                {t(
                  s.cardsLeft[seat] +
                    (s.cardsLeft[seat] === 1 ? ' card' : ' cards'),
                  s.cardsLeft[seat] + '张',
                )}
                {place >= 0 && (
                  <strong>
                    {
                      [
                        t('1st', '头游'),
                        t('2nd', '二游'),
                        t('3rd', '三游'),
                        t('4th', '末游'),
                      ][place]
                    }
                  </strong>
                )}
              </div>
              {offset === 0 && s.displayName && (
                <span className="player-name">{s.displayName}</span>
              )}
              {last === 'pass' ? (
                <span className="pass">{t('Pass', '过')}</span>
              ) : (
                <div className="played">
                  {cards.map((c, i) => (
                    <span
                      key={i}
                      className="mini"
                      role="img"
                      aria-label={cardName(c, t)}
                    >
                      <Face card={c} />
                    </span>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
      <div className="controls">
        <button
          className="gold"
          disabled={!connected || !mine || !selected.length}
          onClick={play}
        >
          {t('Play', '出牌')}
        </button>
        <button
          disabled={!connected || !mine || s.phase !== 'play' || !s.trick.top}
          onClick={() => send({ type: 'pass' })}
        >
          {t('Pass', '过')}
        </button>
        <button disabled={!connected || !mine} onClick={suggest}>
          {t('Hint', '提示')}
        </button>
      </div>
      <section className="hand" aria-label={t('your hand', '我的手牌')}>
        <h2>{t('Your hand', '我的手牌')}</h2>
        <div className="hand-grid">
          {hand.map((c, i) => (
            <button
              key={i}
              className={
                !s.played && received.includes(c) && hand.indexOf(c) === i
                  ? 'received'
                  : ''
              }
              aria-label={cardName(c, t)}
              aria-pressed={selected.includes(i)}
              disabled={exchange && (!mine || !allowed.includes(c))}
              onClick={() =>
                setSelected((a) =>
                  a.includes(i)
                    ? a.filter((n) => n !== i)
                    : exchange
                      ? [i]
                      : [...a, i],
                )
              }
            >
              <Face card={c} />
            </button>
          ))}
        </div>
      </section>
      {s.roomVoice && <VoiceControls token={new URLSearchParams(location.search).get('token')!} t={t}/>}
      {s.tribute &&
        (!s.tributeCompletedAt ||
          now - s.tributeCompletedAt <= 31000 ||
          !s.played) && <TributeText state={s} t={t} />}
      {s.winner !== null && (
        <p className="notice">
          {s.winner === team
            ? t('Your team won the match.', '我方赢得比赛。')
            : t('The other team won the match.', '对方赢得比赛。')}
        </p>
      )}
      <div className="alerts">
        {warnings
          .filter(
            (w) =>
              now - w.at < 3100 ||
              (w.id === s.revision && w.event.action === 'wait'),
          )
          .map((w) => (
            <div role="alert" key={w.id}>
              {warningText(w, s, t)}
            </div>
          ))}
        {problem && (
          <div role="alert">
            {t('Choose a legal play.', '请选择合法牌型。')}
          </div>
        )}
        {!connected && <div>{t('Reconnecting…', '正在重新连接…')}</div>}
      </div>
    </main>
  )
}
