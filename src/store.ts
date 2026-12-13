import type {Cluster} from './cluster.js'
import {Table,type Options} from './table.js'
import type {Database} from './database.js'

export class TableStore {
  tables=new Map<string,Table>()
  tokens=new Map<string,{table:Table,seat:number}>()
  constructor(private db:Database,private cluster:Cluster) {}
  async save(t:Table) {
    await this.db.transaction(async db=>{
      const saved=await db.query(`UPDATE games SET snapshot=$2 WHERE id=$1 AND owner=$3
        AND EXISTS(SELECT 1 FROM copies WHERE id=$3 AND alive_until>clock_timestamp())`,[t.id,t.snapshot(),this.cluster.id])
      if(!saved.rowCount) throw Error('Table ownership expired')
      if(t.game.winner===null || !t.options.seats.every(s=>typeof s==='object')) return
      const ids=t.options.seats.map(s=>s.userId)
      const done=await db.query('SELECT 1 FROM rating_changes WHERE match=$1',[t.matchId])
      if(done.rowCount) return
      const players=await db.query('SELECT id,rating FROM players WHERE id=ANY($1) ORDER BY id FOR UPDATE',[ids])
      const ratings=ids.map(id=>players.rows.find(p=>p.id===id)!.rating as number)
      const team=t.game.winner,other=1-team
      const difference=(ratings[other]+ratings[other+2]-ratings[team]-ratings[team+2])/2
      const delta=Math.round(32*(1-1/(1+10**(difference/400))))
      for(const [i,id] of ids.entries()){
        const after=ratings[i]+(i%2===team?delta:-delta)
        await db.query('UPDATE players SET rating=$2 WHERE id=$1',[id,after])
        await db.query('INSERT INTO rating_changes VALUES($1,$2,$3,$4)',[t.matchId,id,ratings[i],after])
      }
    })
  }
  async restore(activate:(t:Table)=>void,id?:string) {
    const {rows}=await this.db.query(`SELECT snapshot FROM games WHERE owner=$1 AND
      NOT(id=ANY($2::uuid[])) AND ($3::uuid IS NULL OR id=$3)`,[this.cluster.id,[...this.tables.keys()],id??null])
    for(const {snapshot} of rows) {
      if(this.tables.has(snapshot.id)||!this.cluster.active) continue
      const t=this.table(snapshot.options,snapshot.manual)
      t.restore(snapshot)
      if(t.timeout?.action==='wait') t.timeout=null
      this.index(t)
      activate(t)
    }
  }
  table(options:Options,manual:boolean){return new Table(options,manual,t=>this.save(t),()=>this.cluster.active)}
  index(t:Table) {
    this.tables.set(t.id,t)
    t.tokens.forEach((token,seat)=>this.tokens.set(token,{table:t,seat}))
  }
  async close(){await Promise.all([...this.tables.values()].map(t=>t.close()))}
}
