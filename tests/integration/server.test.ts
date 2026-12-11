import {test} from 'node:test'
import assert from 'node:assert/strict'
import {WebSocket} from 'ws'
import {listen} from '../../src/server.js'
import {deck} from '../../src/rules/cards.js'

async function client(base:string,token:string) {
  const ws=new WebSocket(base.replace('http','ws')+'/ws?token='+token)
  const messages:any[]=[]
  let notify:()=>void=()=>{}
  ws.on('message',raw=>{messages.push(JSON.parse(raw.toString()));notify()})
  async function take(check:(m:any)=>boolean=()=>true) {
    for(;;) {
      while(messages.length) { const m=messages.shift(); if(check(m)) return m }
      await new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Missing state')),3000)
        notify=()=>{clearTimeout(timer);resolve()}
      })
    }
  }
  await take(m=>m.type==='state')
  return {ws,take,send:(a:unknown)=>ws.send(JSON.stringify(a))}
}

test('independent tables, deadlines, validation priority and reconnect',async t=>{
  const app=await listen(0,true)
  t.after(app.close)
  const post=async(path:string,body={})=>fetch(app.url+path,{method:'POST',body:JSON.stringify(body)})
  assert.deepEqual(await (await fetch(app.url+'/health')).json(),{ok:true})
  const create=async()=> (await post('/test/tables',{seats:Array(4).fill('open'),deck:deck(),firstLeader:0,clockSeconds:0.18})).json()
  const a=await create(), b=await create()
  const [one,two]=await Promise.all([client(app.url,a.seatTokens[0]),client(app.url,b.seatTokens[0])])
  const observer=await client(app.url,a.seatTokens[1])
  for(const id of [a.tableId,b.tableId]) assert.ok((await post('/test/tables/'+id+'/start')).ok)
  const initial=await one.take()
  assert.equal(initial.hand.length,27)
  assert.deepEqual(initial.hand,deck().filter((_,i)=>i%4===0))
  const waiting=await two.take(m=>m.timeout?.action==='wait')
  assert.equal(waiting.turn,0)
  const again=await client(app.url,b.seatTokens[0])
  again.send({type:'pass'})
  assert.equal((await again.take(m=>m.type==='error')).code,'illegal')
  for(const [raw,code] of [['!','badMessage'],['{"type":"unknown"}','badMessage'],['{"type":"play"}','badMessage'],['{"type":"play","cards":["XX"]}','badCards']]) {
    one.ws.send(raw)
    assert.equal((await one.take(m=>m.type==='error')).code,code)
  }
  observer.send({type:'play',cards:['XX']})
  assert.equal((await observer.take(m=>m.type==='error')).code,'notYourTurn')
  one.send({type:'play',cards:[initial.hand[0]]})
  const pass=await one.take(m=>m.timeout?.action==='pass')
  assert.equal(pass.timeout.seat,1)
  assert.equal(pass.turn,2)
  assert.equal(pass.cardsLeft[0],26)
  assert.ok((await post('/test/tables/'+a.tableId+'/deck',{deck:deck()})).ok)
  assert.equal((await post('/test/tables/'+a.tableId+'/start')).status,409)
})
test('production hides every test route and creates a playable guest table',async t=>{
  const app=await listen(0,false)
  t.after(app.close)
  assert.equal((await fetch(app.url+'/test/tables',{method:'POST'})).status,404)
  const table=await (await fetch(app.url+'/api/guest',{method:'POST',body:'{"displayName":"Lin"}'})).json()
  const p=await client(app.url,table.seatToken)
  p.send({type:'unknown'})
  assert.equal((await p.take()).code,'badMessage')
})
