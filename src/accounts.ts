import {randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import type {Database} from './database.js'

const derive=promisify(scrypt)
export class HttpError extends Error {
  constructor(readonly status:number){super('Request rejected')}
}
const emailOf=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():''
const token=()=>randomBytes(32).toString('hex')
async function hash(password:string) {
  const salt=token()
  return salt+':'+((await derive(password,salt,32)) as Buffer).toString('hex')
}
export class Accounts {
  constructor(readonly db:Database) {}
  async user(header?:string) {
    const value=header?.match(/^Bearer (\S+)$/)?.[1]
    const {rows}=await this.db.query('SELECT p.* FROM sessions s JOIN players p ON p.id=s.player WHERE s.token=$1',[value])
    if(!rows[0]) throw new HttpError(401)
    return rows[0]
  }
  async signup(body:any) {
    const email=emailOf(body.email)
    if(!/^\S+@\S+\.\S+$/.test(email)||typeof body.password!=='string'||body.password.length<8||
      typeof body.displayName!=='string'||!body.displayName.trim()) throw new HttpError(400)
    const id=randomUUID()
    const result=await this.db.query('INSERT INTO players(id,email,name,password) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id',
      [id,email,body.displayName.trim(),await hash(body.password)])
    if(!result.rowCount) throw new HttpError(409)
    return {userId:id}
  }
  async signin(body:any) {
    const email=emailOf(body.email)
    const p=(await this.db.query('SELECT * FROM players WHERE email=$1',[email])).rows[0]
    if(!p||typeof body.password!=='string') throw new HttpError(401)
    const [salt,expected]=p.password.split(':')
    if(!timingSafeEqual(await derive(body.password,salt,32) as Buffer,Buffer.from(expected,'hex'))) throw new HttpError(401)
    if(!p.confirmed) throw new HttpError(403)
    const session=token()
    const saved=await this.db.query('INSERT INTO sessions SELECT $1,id FROM players WHERE id=$2 AND password=$3 RETURNING player',[session,p.id,p.password])
    if(!saved.rowCount) throw new HttpError(401)
    return {userId:p.id,token:session}
  }
}
