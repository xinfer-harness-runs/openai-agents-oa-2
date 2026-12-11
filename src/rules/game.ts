import {deal, ranks, rankValue, rank, readPlay, shuffled, type Play} from './cards.js'

export const seats=[0,1,2,3]
export type Phase='waiting'|'play'|'handOver'|'matchOver'|'tribute'|'returnTribute'
export type Action={type:'play',cards:string[]}|{type:'pass'}|{type:'tribute'|'returnTribute',card:string}
type Exchange={from:number,to:number,card:string,returned:string|null}
type Tribute={givers:number[],refused:boolean,exchanges:Exchange[]}
export function tributeChoices(hand:string[],level:string,returning:boolean) {
  if(returning) {
    const low=hand.filter(c=>ranks.indexOf(rank(c))>=0 && ranks.indexOf(rank(c))<=8)
    if(low.length) return low
    const min=Math.min(...hand.map(c=>rankValue(c,level)))
    return hand.filter(c=>rankValue(c,level)===min)
  }
  const eligible=hand.filter(c=>c!==level+'H')
  const max=Math.max(...eligible.map(c=>rankValue(c,level)))
  return eligible.filter(c=>rankValue(c,level)===max)
}

export class Game {
  levels:string[]
  handLevel:string|null=null
  levelTeam:number
  phase:Phase='waiting'
  hands:string[][]=seats.map(()=>[])
  pending:number[]=[]
  finished:number[]=[]
  lastFinished:number[]|null=null
  winner:number|null=null
  leader=0
  turn:number|null=null
  top:{seat:number,cards:string[]}|null=null
  reading:Play|null=null
  lastPlays:({cards:string[]}|'pass'|null)[]=seats.map(()=>null)
  tribute:Tribute|null=null
  offers:{from:number,card:string}[]=[]
  played=false
  constructor(levels=['2','2'],levelTeam=0) {
    this.levels=[...levels]
    this.levelTeam=levelTeam
  }
  start(cards=shuffled(),firstLeader=Math.floor(Math.random()*4)) {
    if(this.phase!=='waiting' && this.phase!=='handOver') throw Error('Hand already active')
    this.lastFinished=this.finished.length?this.finished:null
    this.finished=[]
    this.hands=deal(cards)
    this.handLevel=this.levels[this.levelTeam]
    this.offers=[]
    this.played=false
    const order=this.lastFinished
    this.newTrick(order?.[0]??firstLeader)
    if(!order) return
    const givers=order[0]%2===order[1]%2?order.slice(2):order.slice(3)
    const refused=givers.flatMap(s=>this.hands[s]).filter(c=>c==='BJ').length===2
    this.tribute={givers,refused,exchanges:[]}
    if(!refused) {
      this.phase='tribute'
      this.turn=null
      this.pending=[...givers]
    }
  }
  private newTrick(leader:number) {
    this.phase='play'
    this.leader=leader
    this.turn=leader
    this.pending=[leader]
    this.top=null
    this.reading=null
    this.lastPlays=seats.map(()=>null)
  }
  finishHand(order:number[]) {
    this.finished=order
    const team=order[0]%2
    const place=order.indexOf((order[0]+2)%4)
    if(this.levels[team]==='A' && this.handLevel==='A' && place<3) this.winner=team
    this.levels[team]=ranks[Math.min(12,ranks.indexOf(this.levels[team])+4-place)]
    this.phase=this.winner===null?'handOver':'matchOver'
    this.levelTeam=team
    this.pending=[]
    this.turn=null
  }
  act(seat:number,action:Action) {
    const phase=action.type==='pass'||action.type==='play'?'play':action.type
    if(this.phase!==phase || !this.pending.includes(seat)) return 'notYourTurn'
    const level=this.handLevel!
    const hand=this.hands[seat].slice()
    const cards=action.type==='play'?action.cards:action.type==='pass'?[]:[action.card]
    for(const c of cards) {
      const index=hand.indexOf(c)
      if(index<0) return 'badCards'
      hand.splice(index,1)
    }
    if(action.type==='tribute'||action.type==='returnTribute') {
      if(!tributeChoices(this.hands[seat],level,action.type==='returnTribute').includes(action.card)) return 'illegal'
      this.hands[seat]=hand
      this.exchange(seat,action)
      return null
    }
    if(action.type==='pass') {
      if(!this.top) return 'illegal'
      this.lastPlays[seat]='pass'
    } else {
      const play=readPlay(cards,level,this.reading)
      if(!play) return 'illegal'
      this.played=true
      this.hands[seat]=hand
      this.top={seat,cards}
      this.reading=play
      this.lastPlays[seat]={cards}
      if(!hand.length) {
        this.finished.push(seat)
        if(this.finished.includes((seat+2)%4)) {
          const rest=[1,2,3].map(i=>(seat+i)%4).filter(s=>!this.finished.includes(s))
          this.finishHand([...this.finished,...rest])
          return null
        }
      }
    }
    const last=this.top!.seat
    for(let distance=1;distance<=4;distance++) {
      const next=(seat+distance)%4
      if(next===last) {
        this.newTrick(this.hands[last].length?last:(last+2)%4)
        break
      }
      if(this.hands[next].length) {
        this.turn=next
        this.pending=[next]
        break
      }
    }
    return null
  }
  private exchange(seat:number,action:{type:'tribute'|'returnTribute',card:string}) {
    const tribute=this.tribute!
    this.pending=this.pending.filter(s=>s!==seat)
    if(action.type==='returnTribute') {
      const e=tribute.exchanges.find(e=>e.to===seat)!
      e.returned=action.card
      this.hands[e.from].push(action.card)
      if(!this.pending.length) this.newTrick(tribute.exchanges[0].from)
      return
    }
    this.offers.push({from:seat,card:action.card})
    if(this.pending.length) return
    const order=this.lastFinished!
    const distance=(s:number)=>(s-order[0]+4)%4
    this.offers.sort((a,b)=>rankValue(b.card,this.handLevel!)-rankValue(a.card,this.handLevel!) || distance(a.from)-distance(b.from))
    tribute.exchanges=this.offers.map((o,i)=>({...o,to:order[i],returned:null}))
    for(const e of tribute.exchanges) this.hands[e.to].push(e.card)
    this.phase='returnTribute'
    this.pending=tribute.exchanges.map(e=>e.to)
  }
}
