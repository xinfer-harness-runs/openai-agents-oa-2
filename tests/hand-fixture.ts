import { WebSocket } from 'ws'
import { deck } from '../src/rules/cards.js'
import type { State } from '../src/table.js'

// Reserve specific cards first, then round-robin the unused cards into free slots.
export function orderedDeal(reserved: string[][]) {
  const available = deck(),
    hands = reserved.map((h) => h.slice())
  for (const c of hands.flat()) {
    const i = available.indexOf(c)
    if (i < 0) throw Error('Invalid reserved face ' + c)
    available.splice(i, 1)
  }
  for (let i = 0; i < 27; i++)
    for (const h of hands) if (h.length <= i) h.push(available.shift()!)
  return hands[0].flatMap((_, i) => hands.map((h) => h[i]))
}

// With all followers passing, seat 0 goes out first and seat 2 inherits the lead.
export async function finishFirstHand(base: string, tokens: string[]) {
  const sockets = tokens.map(
    (token) => new WebSocket(base.replace('http', 'ws') + '/ws?token=' + token),
  )
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error('Hand did not finish')),
        10000,
      )
      for (const ws of sockets)
        ws.on('message', (raw) => {
          const s = JSON.parse(raw.toString()) as State
          if (s.type !== 'state') {
            clearTimeout(timer)
            reject(Error(raw.toString()))
            return
          }
          if (s.phase === 'handOver' || s.phase === 'matchOver') {
            clearTimeout(timer)
            resolve()
            return
          }
          if (s.turn === s.seat)
            ws.send(
              JSON.stringify(
                s.trick.top
                  ? { type: 'pass' }
                  : { type: 'play', cards: [s.hand[0]] },
              ),
            )
        })
    })
  } finally {
    for (const ws of sockets) ws.close()
  }
}
