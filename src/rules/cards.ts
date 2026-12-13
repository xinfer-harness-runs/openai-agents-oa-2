export const ranks = '2 3 4 5 6 7 8 9 10 J Q K A'.split(' ')
export const suits = ['S','H','C','D']
export const rank = (card:string) => card.endsWith('J') ? card : card.slice(0,-1)
export function rankValue(card:string, level:string) {
  const r = rank(card)
  return r==='BJ' ? 15 : r==='SJ' ? 14 : r===level ? 13 : ranks.indexOf(r)
}
export function deck() {
  const faces = [...ranks.flatMap(r=>suits.map(s=>r+s)), 'SJ','BJ']
  return [...faces,...faces]
}
export function shuffled() {
  const cards=deck()
  for(let i=cards.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1))
    ;[cards[i],cards[j]]=[cards[j],cards[i]]
  }
  return cards
}
export const deal = (cards:string[]) => [0,1,2,3].map(s=>cards.filter((_,i)=>i%4===s))

export type Kind = 'single'|'pair'|'triple'|'house'|'straight'|'pairs'|'triples'|'bomb'|'flush'|'jokers'
export type Play = {kind:Kind, high:number, tier:number}
type Pattern = Play & {needs:string[], suit?:string}
const cache = new Map<string,Pattern[]>()
function patterns(level:string) {
  const cached=cache.get(level)
  if(cached) return cached
  const all:Pattern[]=[]
  function add(kind:Kind,needs:string[],high:number,tier=0,suit?:string) {
    all.push({kind,needs,high,tier,suit})
  }
  for(const r of [...ranks,'SJ','BJ']) {
    const high=rankValue(r.length===2 && r.endsWith('J')?r:r+'S',level)
    add('single',[r],high)
    add('pair',[r,r],high)
    if(r.endsWith('J') && r!=='J') continue
    add('triple',[r,r,r],high)
    for(const p of ranks.filter(p=>p!==r)) add('house',[r,r,r,p,p],high)
    for(let n=4;n<=10;n++) add('bomb',Array(n).fill(r),high,n)
  }
  for(const [kind,n,m] of [['straight',5,1],['pairs',3,2],['triples',2,3]] as const) {
    const run=['A',...ranks]
    for(let i=0;i+n<=run.length;i++) {
      const needs=run.slice(i,i+n).flatMap(r=>Array<string>(m).fill(r))
      add(kind,needs,i+n-2)
      if(kind==='straight') for(const suit of suits) add('flush',needs,i+n-2,5.5,suit)
    }
  }
  add('jokers',['SJ','SJ','BJ','BJ'],16,11)
  all.sort((a,b)=>b.tier-a.tier || b.high-a.high)
  cache.set(level,all)
  return all
}
function beats(p:Play,top?:Play|null) {
  return !top || p.tier>top.tier || (p.kind===top.kind && p.tier===top.tier && p.high>top.high)
}
function select(hand:string[],level:string,p:Pattern) {
  const pool=hand.slice(), cards:string[]=[]
  let usedWild=false
  for(const r of p.needs) {
    let i=pool.findIndex(c=>c!==level+'H' && rank(c)===r && (!p.suit || c.endsWith(p.suit)))
    if(i<0 && r!=='SJ' && r!=='BJ') {
      i=pool.indexOf(level+'H')
      usedWild=true
    }
    if(i<0) return null
    cards.push(pool.splice(i,1)[0])
  }
  if(p.kind==='straight' && !usedWild && cards.every(c=>c.at(-1)===cards[0].at(-1))) return null
  return cards
}
export function readPlay(cards:string[],level:string,top?:Play|null):Play|null {
  for(const p of patterns(level)) {
    if(p.needs.length===cards.length && beats(p,top) && select(cards,level,p)) {
      return {kind:p.kind,high:p.high,tier:p.tier}
    }
  }
  return null
}
export function hint(hand:string[],level:string,top?:Play|null) {
  const candidates=patterns(level).filter(p=>beats(p,top)).sort((a,b)=>
    a.tier-b.tier || b.needs.length-a.needs.length || a.high-b.high)
  for(const p of candidates) {
    const cards=select(hand,level,p)
    if(cards) return cards
  }
  return []
}
