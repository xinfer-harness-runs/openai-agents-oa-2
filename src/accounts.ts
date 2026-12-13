import {randomBytes,randomInt,randomUUID,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import type {Database} from './database.js'

const derive=promisify(scrypt)
import {HttpError} from './errors.js'
import {Providers} from './providers.js'
import type {PoolClient} from 'pg'
const emailOf=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():''
const token=()=>randomBytes(32).toString('hex')
async function hash(password:string) {
  const salt=token()
  return salt+':'+((await derive(password,salt,32)) as Buffer).toString('hex')
}
export class Accounts {
  readonly providers=new Providers()
  constructor(readonly db:Database) {}
  async user(header?:string) {
    const value=header?.match(/^Bearer (\S+)$/)?.[1]
    const {rows}=await this.db.query('SELECT p.* FROM sessions s JOIN players p ON p.id=s.player WHERE s.token=$1',[value])
    if(!rows[0]) throw new HttpError(401)
    return rows[0]
  }
  async signup(body:any) {
    await this.providers.verify(body.turnstileToken)
    const email=emailOf(body.email)
    if(!/^\S+@\S+\.\S+$/.test(email)||typeof body.password!=='string'||body.password.length<8||
      typeof body.displayName!=='string'||!body.displayName.trim()) throw new HttpError(400)
    const password=await hash(body.password)
    return this.db.transaction(async db=>{
      const result=await db.query(`INSERT INTO players(id,email,name,password,confirmed) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(email) DO UPDATE SET name=excluded.name,password=excluded.password,confirmed=excluded.confirmed
        WHERE NOT players.confirmed RETURNING id`,[randomUUID(),email,body.displayName.trim(),password,!this.providers.email])
      if(!result.rowCount) throw new HttpError(409)
      const userId=result.rows[0].id
      if(this.providers.email) await this.issue(db,userId,email,'signup')
      return {userId}
    })
  }
  private async issue(db:PoolClient,id:string,email:string,purpose:string) {
    const code=randomInt(1000000).toString().padStart(6,'0')
    await db.query(`INSERT INTO codes(player,purpose,code,expires) VALUES($1,$2,$3,now()+interval '10 minutes')
      ON CONFLICT(player,purpose) DO UPDATE SET code=excluded.code,expires=excluded.expires,tries=0`,[id,purpose,code])
    await this.providers.send(db,{to:email,subject:purpose==='signup'?'Confirm your Guandan account':'Reset your Guandan password',text:'Your verification code is '+code+'.'})
  }
  async emailAction(path:string,body:any) {
    if(!this.providers.email) throw new HttpError(404)
    const email=emailOf(body.email)
    const forgot=path.endsWith('/forgot'), reset=path.endsWith('/reset')
    if(forgot) await this.providers.verify(body.turnstileToken)
    if(reset && (typeof body.password!=='string'||body.password.length<8)) throw new HttpError(400)
    const ok=await this.db.transaction(async db=>{
      const p=(await db.query('SELECT id,confirmed FROM players WHERE email=$1 FOR UPDATE',[email])).rows[0]
      if(forgot) {
        if(p?.confirmed) await this.issue(db,p.id,email,'reset')
        return true
      }
      if(!p) return false
      const args=[p.id,reset?'reset':'signup']
      const c=(await db.query('SELECT code FROM codes WHERE player=$1 AND purpose=$2 AND expires>now() AND tries<5',args)).rows[0]
      if(!c) return false
      if(body.code!==c.code) {
        await db.query('UPDATE codes SET tries=tries+1 WHERE player=$1 AND purpose=$2',args)
        return false
      }
      await db.query('DELETE FROM codes WHERE player=$1 AND purpose=$2',args)
      if(reset) {
        await db.query('UPDATE players SET password=$2 WHERE id=$1',[p.id,await hash(body.password)])
        await db.query('DELETE FROM sessions WHERE player=$1',[p.id])
      } else await db.query('UPDATE players SET confirmed=true WHERE id=$1',[p.id])
      return true
    })
    if(!ok) throw new HttpError(400)
    return {}
  }
  async signin(body:any) {
    await this.providers.verify(body.turnstileToken)
    const email=emailOf(body.email)
    const p=(await this.db.query('SELECT * FROM players WHERE email=$1',[email])).rows[0]
    if(!p||typeof body.password!=='string') throw new HttpError(401)
    const [salt,expected]=p.password.split(':')
    if(!timingSafeEqual(await derive(body.password,salt,32) as Buffer,Buffer.from(expected,'hex'))) throw new HttpError(401)
    if(!p.confirmed) throw new HttpError(403)
    const session=token()
    const saved=await this.db.query('INSERT INTO sessions SELECT $1,id FROM players WHERE id=$2 AND password=$3 FOR SHARE RETURNING player',[session,p.id,p.password])
    if(!saved.rowCount) throw new HttpError(401)
    return {userId:p.id,token:session}
  }
}
