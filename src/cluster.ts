import {randomUUID} from 'node:crypto'
import {hostname} from 'node:os'
import type {Database} from './database.js'
import type {Table} from './table.js'
import {HttpError} from './errors.js'

const lease="clock_timestamp()+interval '6 seconds'"
const live='alive_until > clock_timestamp()'
const allocationLock='SELECT pg_advisory_xact_lock(17503813)'
type Load={cpu:number,memory:number}
export class Cluster {
  readonly id=randomUUID()
  readonly name=process.env.COPY_NAME??hostname()
  private retired=false
  private until=0
  constructor(private db:Database) {}
  get active(){return !this.retired && performance.now()<this.until}
  async register(address:string,load:Load) {
    const start=performance.now()
    await this.db.transaction(async db=>{
      await db.query(allocationLock)
      // A freshly bound endpoint cannot still belong to the preceding process.
      await db.query('DELETE FROM copies WHERE address=$1',[address])
      await db.query(`INSERT INTO copies VALUES($1,$2,$3,${lease},$4,$5)`,[this.id,this.name,address,load.cpu,load.memory])
    })
    this.until=start+5500
  }
  async tick(load:Load) {
    const start=performance.now()
    const result=await this.db.query(`UPDATE copies SET alive_until=${lease},cpu=$2,memory=$3 WHERE id=$1 AND ${live}`,[this.id,load.cpu,load.memory])
    if(!result.rowCount) throw Error('Replica lease expired')
    this.until=start+5500
    await this.recover()
  }
  async recover() {
    await this.db.transaction(async db=>{
      await db.query(allocationLock)
      await db.query(`DELETE FROM copies WHERE NOT (${live})`)
      await db.query(`UPDATE games SET owner=$1 WHERE (owner IS NULL OR NOT EXISTS
        (SELECT 1 FROM copies WHERE id=games.owner)) AND EXISTS (SELECT 1 FROM copies WHERE id=$1 AND ${live})`,[this.id])
    })
  }
  async place(table:Table) {
    return this.db.transaction(async db=>{
      await db.query(allocationLock)
      const pick=(await db.query(`SELECT c.id FROM copies c WHERE ${live} AND cpu<=0.8 AND memory<=0.8
        ORDER BY (SELECT count(*) FROM games g WHERE g.owner=c.id),c.name LIMIT 1`)).rows[0]
      if(!pick) throw new HttpError(503)
      await db.query('INSERT INTO games(id,snapshot,owner) VALUES($1,$2,$3)',[table.id,table.snapshot(),pick.id])
      return pick.id===this.id
    })
  }
  async route(key:string,byToken=false) {
    const condition=byToken?"g.snapshot->'tokens' ? $1":"g.id::text=$1"
    return (await this.db.query(`SELECT g.id,c.id AS owner,c.name,c.address FROM games g
      LEFT JOIN copies c ON c.id=g.owner AND ${live} WHERE ${condition}`,[key])).rows[0]
  }
  async leave() {
    this.retired=true
    await this.db.transaction(async db=>{
      await db.query(allocationLock)
      await db.query('DELETE FROM copies WHERE id=$1',[this.id])
    })
  }
}
