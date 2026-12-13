import {test} from 'node:test'
import assert from 'node:assert/strict'
import {WebSocket} from 'ws'
import {listen} from '../../src/server.js'
import {api} from '../api.js'
import {deck,hint,rankValue} from '../../src/rules/cards.js'
import type {State} from '../../src/table.js'

for(const [model,delay] of [['fake',20],['fake-illegal',20],['fake',500]] as const){
  test(model+' model leads and follows with delay '+delay,async t=>{
    const app=await listen(0,true)
    t.after(app.close)
    const call=api(app.url)
    const cards=deck(),hand=cards.filter((_,i)=>i%4===0)
    const table=await (await call('/test/tables',{seats:['model','model','open','open'],firstLeader:0,deck:cards,botDelayMs:delay,aiModel:model,clockSeconds:0.22})).json()
    assert.equal(table.seatTokens[0],null)
    const ws=new WebSocket(app.url.replace('http','ws')+'/ws?token='+table.seatTokens[2])
    const result=new Promise<State>((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Model did not take its turn')),2000)
      ws.on('message',raw=>{
        const s=JSON.parse(String(raw))
        if(s.turn===2){clearTimeout(timeout);resolve(s)}
      })
    })
    await call('/test/tables/'+table.tableId+'/start',{})
    const s=await result
    const normal=model==='fake'&&delay<200
    const low=hand.slice().sort((a,b)=>rankValue(a,'2')-rankValue(b,'2'))[0]
    assert.deepEqual(s.lastPlays[0],{cards:normal?hint(hand,'2',null):[low]})
    if(!normal) assert.equal(s.lastPlays[1],'pass')
  })
}
