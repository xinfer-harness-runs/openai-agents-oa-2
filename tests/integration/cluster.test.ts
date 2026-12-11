import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import pg from 'pg'
import {WebSocket} from 'ws'
import {api} from '../api.js'

test('two copies place tables, share play, replace seats and recover a killed owner', {timeout:35000},async t=>{
  const db=new pg.Pool({connectionString:process.env.DATABASE_URL})
  const schema='cluster_'+process.pid
  await db.query('CREATE SCHEMA '+schema)
  const database=new URL(process.env.DATABASE_URL!)
  database.searchParams.set('options','-c search_path='+schema)
  const port=30000+process.pid%10000
  const base=(n:number)=>'http://127.0.0.1:'+(port+n)
  const child=spawn('pnpm',['start:cluster'],{detached:true,env:{...process.env,DATABASE_URL:database.href,PORT:String(port),TEST_MODE:'1'}})
  let log=''
  child.stdout.on('data',s=>log+=s)
  child.stderr.on('data',s=>log+=s)
  t.after(async()=>{
    try{process.kill(-child.pid!,'SIGKILL')}catch{}
    await db.query('DROP SCHEMA '+schema+' CASCADE')
    await db.end()
  })
  async function until(condition:()=>Promise<boolean>,ms:number) {
    const end=Date.now()+ms
    do {
      if(await condition().catch(()=>false)) return
      if(child.exitCode!==null) break
      await sleep(60)
    }while(Date.now()<end)
    assert.fail('Cluster condition timed out. '+log)
  }
  await until(async()=>(await Promise.all([0,1,2].map(n=>fetch(base(n)+'/health')))).every(r=>r.ok),9000)
  const names=await Promise.all([1,2].map(async n=>(await (await fetch(base(n)+'/health')).json()).copy))
  assert.notEqual(names[0],names[1])
  const create=async()=>(await api(base(1))('/test/tables',{seats:Array(4).fill('open'),firstLeader:0})).json()
  const owner=async(id:string)=>(await (await fetch(base(0)+'/test/tables/'+id)).json()).copy
  const [a,b]=await Promise.all([create(),create()])
  const name=await owner(a.tableId)
  assert.notEqual(name,await owner(b.tableId))
  const other=names.indexOf(name)===0?2:1
  assert.equal((await api(base(other))('/test/tables/'+a.tableId+'/start',{})).status,200)
  const open=(n:number,seat:number)=>new WebSocket(base(n).replace('http','ws')+'/ws?token='+a.seatTokens[seat])
  const state=async(ws:WebSocket)=>JSON.parse(String((await once(ws,'message'))[0]))
  const first=open(1,0)
  await state(first)
  const closed=once(first,'close')
  const leader=open(2,0),before=await state(leader)
  assert.equal((await closed)[0],4001)
  const follower=open(1,1)
  await state(follower)
  const updates=Promise.all([state(leader),state(follower)])
  const at=Date.now()
  leader.send(JSON.stringify({type:'play',cards:[before.hand[0]]}))
  const [accepted,observed]=await updates
  assert.equal(accepted.revision,observed.revision)
  assert.ok(Date.now()-at<1000)
  const pid=Number(log.match(new RegExp(name+' pid=(\\d+)'))?.[1])
  assert.ok(pid)
  process.kill(pid,'SIGKILL')
  await until(async()=>await owner(a.tableId)===names[other-1],13000)
  const resumed=open(other,0),after=await state(resumed)
  assert.deepEqual(after.hand,accepted.hand)
  assert.equal(after.revision,accepted.revision)
  assert.ok(after.deadlines[1]-Date.now()>27000)
  resumed.close()
})
