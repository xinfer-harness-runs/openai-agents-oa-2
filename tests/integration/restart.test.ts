import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {WebSocket} from 'ws'

test('an acknowledged play survives SIGKILL with the same tokens and a fresh deadline',async t=>{
  const port=33000+process.pid%20000,base='http://127.0.0.1:'+port
  function start() {
    return spawn(process.execPath,['--import','tsx','src/server.ts'],{env:{...process.env,PORT:String(port),TEST_MODE:'1'},stdio:'ignore'})
  }
  let child=start()
  t.after(()=>{child.kill('SIGKILL')})
  async function ready(){
    for(let i=0;i<100;i++){
      if((await fetch(base+'/health').catch(()=>null))?.ok) return
      await sleep(50)
    }
    throw Error('server failed to start')
  }
  await ready()
  const post=(path:string,body={})=>fetch(base+path,{method:'POST',body:JSON.stringify(body)})
  const {tableId,seatTokens}=await (await post('/test/tables',{seats:Array(4).fill('open'),firstLeader:0})).json()
  await post('/test/tables/'+tableId+'/start')
  const connect=()=>new WebSocket(base.replace('http','ws')+'/ws?token='+seatTokens[0])
  const ws=connect()
  const first=JSON.parse(String((await once(ws,'message'))[0]))
  ws.send(JSON.stringify({type:'play',cards:first.hand.slice(0,1)}))
  const accepted=JSON.parse(String((await once(ws,'message'))[0]))
  child.kill('SIGKILL')
  await once(child,'exit')
  child=start()
  await ready()
  const again=connect()
  const resumed=await Promise.race([once(again,'message').then(([raw])=>JSON.parse(String(raw))),once(again,'close').then(()=>null)])
  assert.ok(resumed,'seat token must reopen the saved table')
  assert.deepEqual(resumed.hand,accepted.hand)
  assert.deepEqual(resumed.trick,accepted.trick)
  assert.equal(resumed.turn,1)
  assert.ok(resumed.deadlines[1]-Date.now()>27500)
  again.close()
  child.kill('SIGTERM')
  await sleep(100)
  assert.equal((await fetch(base+'/health')).status,503)
  await once(child,'exit')
})
