import {randomUUID} from 'node:crypto'
import {WebSocket} from 'ws'
import {Game, seats, tributeChoices, type Action} from './rules/game.js'
import {rankValue,hint} from './rules/cards.js'

export type Options={seats:('open'|'bot')[], levels?:string[], levelTeam?:number, deck?:string[], firstLeader?:number, clockSeconds?:number, botDelayMs?:number,displayName?:string}
type Timeout={seat:number,action:Action['type']|'wait'}
export type State=ReturnType<Table['view']>
export function automatic(state:State):Action {
  const {phase,hand,handLevel,reading}=state
  if(phase==='tribute'||phase==='returnTribute') {
    const choices=tributeChoices(hand,handLevel!,phase==='returnTribute')
    choices.sort((a,b)=>rankValue(a,handLevel!)-rankValue(b,handLevel!))
    return {type:phase,card:choices[0]}
  }
  const cards=hint(hand,handLevel!,reading)
  return cards.length?{type:'play',cards}:{type:'pass'}
}
function parse(raw:string):Action|null {
  try {
    const m=JSON.parse(raw)
    if(m?.type==='pass'||(m?.type==='play' && Array.isArray(m.cards))||
       ((m?.type==='tribute'||m?.type==='returnTribute') && Object.hasOwn(m,'card'))) return m
  } catch {}
  return null
}

export class Table {
  id=randomUUID()
  matchId=randomUUID()
  tokens=seats.map(()=>randomUUID())
  clients=seats.map(()=>new Set<WebSocket>())
  game:Game
  nextDeck?:string[]
  deadlines=new Map<number,number>()
  timeout:Timeout|null=null
  private timer?:NodeJS.Timeout
  revision=0
  tributeCompletedAt:number|null=null
  constructor(readonly options:Options,readonly manual:boolean) {
    this.game=new Game(options.levels,options.levelTeam)
    this.nextDeck=options.deck
  }
  start() {
    const g=this.game
    g.start(this.nextDeck,g.phase==='waiting'?this.options.firstLeader:undefined)
    this.nextDeck=undefined
    this.timeout=null
    this.tributeCompletedAt=g.tribute?.refused?Date.now():null
    this.changed()
  }
  view(seat:number) {
    const g=this.game
    return {type:'state' as const,tableId:this.id,matchId:this.matchId,seat,hand:g.hands[seat],phase:g.phase,
      pending:g.pending,turn:g.turn,levels:g.levels,handLevel:g.handLevel,trick:{leader:g.leader,top:g.top},
      lastPlays:g.lastPlays,finished:g.finished,cardsLeft:g.hands.map(h=>h.length),winner:g.winner,
      lastFinished:g.lastFinished,tribute:g.tribute,timeout:this.timeout,reading:g.reading,offers:g.offers,
      played:g.played,displayName:this.options.displayName,revision:this.revision,tributeCompletedAt:this.tributeCompletedAt,
      clockSeconds:this.options.clockSeconds??30,deadlines:Object.fromEntries(this.deadlines)}
  }
  attach(seat:number,ws:WebSocket) {
    this.clients[seat].add(ws)
    ws.on('close',()=>this.clients[seat].delete(ws))
    ws.send(JSON.stringify(this.view(seat)))
    ws.on('message',raw=>{
      const action=parse(raw.toString())
      const code=action?this.apply(seat,action,null):'badMessage'
      if(code) ws.send(JSON.stringify({type:'error',code,message:{
        badMessage:'Invalid seat message.',notYourTurn:'Wait for your turn.',badCards:'Check the cards in your hand.',illegal:'Choose a legal play.'
      }[code]}))
    })
  }
  private apply(seat:number,action:Action,timeout:Timeout|null) {
    const before=this.game.phase
    const error=this.game.act(seat,action)
    if(error) return error
    this.deadlines.delete(seat)
    if(before!==this.game.phase) this.deadlines.clear()
    if(before==='returnTribute' && this.game.phase==='play') this.tributeCompletedAt=Date.now()
    this.timeout=timeout
    this.changed()
    return null
  }
  private changed() {
    clearTimeout(this.timer)
    this.revision++
    const delay=(this.options.clockSeconds??30)*1000
    for(const s of this.game.pending) if(!this.deadlines.has(s)) this.deadlines.set(s,Date.now()+delay)
    for(const s of seats) {
      const text=JSON.stringify(this.view(s))
      for(const ws of this.clients[s]) if(ws.readyState===WebSocket.OPEN) ws.send(text)
    }
    if(this.game.phase==='handOver' && !this.manual) {
      this.timer=setTimeout(()=>this.start(),5000)
      return
    }
    const next=Array.from(this.deadlines).filter(([s])=>this.game.pending.includes(s) && !(this.timeout?.action==='wait' && this.timeout.seat===s))
      .sort((a,b)=>a[1]-b[1])[0]
    if(next) this.timer=setTimeout(()=>this.expire(next[0]),Math.max(0,next[1]-Date.now()))
  }
  private expire(seat:number) {
    if(this.game.phase==='play' && !this.game.top) {
      this.timeout={seat,action:'wait'}
      this.changed()
    } else {
      const action:Action=this.game.phase==='play'?{type:'pass'}:automatic(this.view(seat))
      this.apply(seat,action,{seat,action:action.type})
    }
  }
  close() { clearTimeout(this.timer) }
}
export function connectBot(url:string,token:string,delay:number) {
  const ws=new WebSocket(url+'/ws?token='+token)
  let timer:NodeJS.Timeout
  ws.on('error',()=>{})
  ws.on('close',()=>clearTimeout(timer))
  ws.on('message',raw=>{
    const state=JSON.parse(raw.toString()) as State
    clearTimeout(timer)
    if(state.type==='state' && state.pending.includes(state.seat)) {
      timer=setTimeout(()=>{
        if(ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify(automatic(state)))
      },delay)
    }
  })
  return ws
}
