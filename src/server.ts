import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {WebSocketServer,type WebSocket} from 'ws'
import {deck,ranks} from './rules/cards.js'
import {Table,connectBot,type Options} from './table.js'

import {Database} from './database.js'
import {HttpError} from './errors.js'
import {Accounts} from './accounts.js'

interface Store {
  add(table:Table):void
  get(id:string):Table|undefined
  seat(token:string):{table:Table,seat:number}|undefined
  close():void
}
class MemoryStore implements Store {
  tables=new Map<string,Table>()
  tokens=new Map<string,{table:Table,seat:number}>()
  add(table:Table) {
    this.tables.set(table.id,table)
    table.tokens.forEach((token,seat)=>this.tokens.set(token,{table,seat}))
  }
  get(id:string){return this.tables.get(id)}
  seat(token:string){return this.tokens.get(token)}
  close(){for(const t of this.tables.values()) t.close()}
}
const sortedDeck=deck().sort().join(' ')
const validDeck=(d:unknown)=>Array.isArray(d) && d.length===108 && d.slice().sort().join(' ')===sortedDeck
function valid(o:Options) {
  return Array.isArray(o.seats) && o.seats.length===4 && o.seats.every(s=>s==='bot'||s==='open') &&
    (!o.deck || validDeck(o.deck)) && (!o.levels || (o.levels.length===2 && o.levels.every(r=>ranks.includes(r)))) &&
    (o.firstLeader===undefined || [0,1,2,3].includes(o.firstLeader)) &&
    (o.levelTeam===undefined || [0,1].includes(o.levelTeam)) &&
    (o.botDelayMs===undefined || Number.isFinite(o.botDelayMs) && o.botDelayMs>=0) &&
    (o.clockSeconds===undefined || Number.isFinite(o.clockSeconds) && o.clockSeconds>0)
}
export async function listen(port:number,testMode:boolean) {
  const db=new Database()
  await db.migrate()
  const accounts=new Accounts(db)
  const store:Store=new MemoryStore(), bots=new Set<WebSocket>()
  const sockets=new WebSocketServer({noServer:true,maxPayload:16384})
  let url:string
  function create(options:Options,manual:boolean) {
    const t=new Table(options,manual)
    store.add(t)
    options.seats.forEach((s,i)=>{
      if(s==='bot') bots.add(connectBot(url.replace('http','ws'),t.tokens[i],options.botDelayMs??800))
    })
    return t
  }
  const server=createServer(async(req,res)=>{
    const path=new URL(req.url??'/','http://localhost').pathname
    function json(status:number,data:unknown) {
      res.writeHead(status,{'content-type':'application/json'})
      res.end(JSON.stringify(data))
    }
    try {
      if(path==='/health') return json(200,{ok:true})
      if(!testMode && path.startsWith('/test/')) return json(404,{})
      if(req.method==='POST') {
        let raw=''
        for await(const chunk of req) {
          raw+=chunk
          if(raw.length>16384) return json(413,{})
        }
        const body=JSON.parse(raw||'{}')
        if(['/api/signup/confirm','/api/password/forgot','/api/password/reset'].includes(path)) return json(200,await accounts.emailAction(path,body))
        if(path==='/api/signup') return json(201,await accounts.signup(body))
        if(path==='/api/signin') return json(200,await accounts.signin(body))
        if(path==='/api/guest') {
          const t=create({seats:['open','bot','bot','bot'],displayName:String(body.displayName??'').slice(0,80)},false)
          t.start()
          return json(201,{tableId:t.id,seatToken:t.tokens[0]})
        }
        if(path==='/test/tables') {
          if(!valid(body)) return json(400,{})
          const t=create(body,true)
          return json(201,{tableId:t.id,matchId:t.matchId,seatTokens:t.tokens.map((token,i)=>body.seats[i]==='bot'?null:token)})
        }
        const match=path.match(/^\/test\/tables\/([^/]+)\/(deck|start)$/)
        const t=match && store.get(match[1])
        if(t && match) {
          if(match[2]==='deck') {
            if(!validDeck(body.deck)) return json(400,{})
            t.nextDeck=body.deck
          } else {
            if(t.game.phase!=='waiting' && t.game.phase!=='handOver') return json(409,{})
            t.start()
          }
          return json(200,{})
        }
      }
      if(req.method==='GET') {
        if(path==='/api/config') return json(200,{email:accounts.providers.email,siteKey:accounts.providers.siteKey})
        if(path==='/test/emails' && process.env.EMAIL_PROVIDER==='test') {
          const email=new URL(req.url!,'http://localhost').searchParams.get('to')
          return json(200,accounts.providers.mailbox.filter(m=>m.to===email))
        }
        const user=path.match(/^\/api\/users\/([^/]+)$/)
        if(user) {
          await accounts.user(req.headers.authorization)
          const p=(await db.query('SELECT id AS "userId",name AS "displayName",rating FROM players WHERE id::text=$1',[user[1]])).rows[0]
          return json(p?200:404,p??{})
        }
        const assets:Record<string,[string,string]>={
          '/app.js':['dist/app.js','text/javascript'],'/app.css':['dist/app.css','text/css']
        }
        const asset=assets[path]??((path==='/'||path==='/about'||/^\/play\/[^/]+$/.test(path))?['src/web/index.html','text/html']:null)
        if(asset) {
          const file=await readFile(asset[0])
          res.writeHead(200,{'content-type':asset[1]+'; charset=utf-8'})
          res.end(file)
          return
        }
      }
      json(404,{})
    } catch(error) {json(error instanceof HttpError?error.status:400,{})}
  })
  server.on('upgrade',(req,socket,head)=>{
    const path=new URL(req.url??'/','http://localhost')
    if(path.pathname!=='/ws') return socket.destroy()
    sockets.handleUpgrade(req,socket,head,ws=>{
      const entry=store.seat(path.searchParams.get('token')??'')
      if(entry) entry.table.attach(entry.seat,ws)
      else ws.close(1008,'Unknown seat')
    })
  })
  await new Promise<void>(resolve=>server.listen(port,resolve))
  const address=server.address()
  if(!address || typeof address==='string') throw Error('Expected TCP listener')
  url='http://127.0.0.1:'+address.port
  return {url,close:async()=>{
    store.close()
    await db.end()
    for(const bot of bots) bot.terminate()
    for(const ws of sockets.clients) ws.terminate()
    sockets.close()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  await listen(Number(process.env.PORT??3000),process.env.TEST_MODE==='1')
}
