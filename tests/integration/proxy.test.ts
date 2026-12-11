import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {WebSocket, WebSocketServer} from 'ws'

test('proxy discovers a healthy backend and preserves a WebSocket stream',async t=>{
  const backend=createServer((req,res)=>res.end(JSON.stringify({ok:true,copy:'example'})))
  const seats=new WebSocketServer({server:backend})
  seats.on('connection',ws=>ws.on('message',data=>ws.send(data)))
  backend.listen(0,'127.0.0.1')
  await once(backend,'listening')
  t.after(()=>{seats.close();backend.close()})
  const address=backend.address()
  assert.ok(address && typeof address==='object')
  const port=34000+process.pid%10000
  const child=spawn(process.execPath,['--import','tsx','scripts/proxy.ts'],{env:{...process.env,PORT:String(port),BACKENDS:'127.0.0.1:'+address.port}})
  t.after(()=>child.kill())
  let ready=false
  for(let i=0;i<60&&!ready;i++) {
    ready=(await fetch('http://127.0.0.1:'+port+'/health').catch(()=>null))?.ok??false
    if(!ready) await sleep(50)
  }
  assert.ok(ready,'proxy must serve health')
  const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws?token=sample')
  await once(ws,'open')
  ws.send('hello')
  assert.equal(String((await once(ws,'message'))[0]),'hello')
  ws.close()
})
