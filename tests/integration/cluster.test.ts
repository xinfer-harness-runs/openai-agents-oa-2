import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import pg from 'pg'
import {WebSocket} from 'ws'
import {api} from '../api.js'

async function launch(t:import('node:test').TestContext) {
  const db=new pg.Pool({connectionString:process.env.DATABASE_URL})
  const schema='cluster_'+process.pid
  await db.query('CREATE SCHEMA '+schema)
  const database=new URL(process.env.DATABASE_URL!)
  database.searchParams.set('options','-c search_path='+schema)
  const port=30000+process.pid%10000
  const base=(n:number)=>'http://127.0.0.1:'+(port+n)
  const child=spawn('pnpm',['start:cluster'],{detached:true,env:{...process.env,DATABASE_URL:database.href,PORT:String(port),TEST_MODE:'1',EMAIL_PROVIDER:'test'}})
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
  const pidOf=(name:string)=>Number(log.match(new RegExp(name+' pid=(\\d+)'))?.[1])
  return {db,schema,base,names,until,pidOf}
}
test('two copies share accounts, place tables, replace seats and fence a frozen owner', {timeout:35000},async t=>{
  const {db,schema,base,names,until,pidOf}=await launch(t)
  const call=[api(base(1)),api(base(2))]
  async function account(n:number) {
    const email='player'+n+'@example.net',password='ample password'
    const body={email,password,displayName:'Player '+n}
    assert.equal((await call[n]('/api/signup',body)).status,201)
    const inbox=async()=>(await call[1-n]('/test/emails?to='+email)).json()
    const [mail]=await inbox()
    assert.ok(mail,'other copy sees the confirmation email')
    const code=mail.text.match(/\d{6}/)[0]
    assert.equal((await call[1-n]('/api/signup/confirm',{email,code})).status,200)
    const signed=await (await call[n]('/api/signin',body)).json()
    assert.equal((await call[1-n]('/api/users/'+signed.userId,undefined,signed.token)).status,200)
    return {...signed,email,inbox}
  }
  const players=await Promise.all([account(0),account(1)])
  const seats=[...players.map(({userId})=>({userId})),'open','open']
  const create=async()=>(await call[0]('/test/tables',{seats,firstLeader:0})).json()
  const owner=async(id:string)=>(await (await fetch(base(0)+'/test/tables/'+id)).json()).copy
  const [a,b]=await Promise.all([create(),create()])
  const name=await owner(a.tableId)
  assert.notEqual(name,await owner(b.tableId))
  // Keep the sampled load deterministic while the real heartbeats continue.
  await db.query(`CREATE FUNCTION ${schema}.busy() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN NEW.cpu=0.9; RETURN NEW; END $$`)
  await db.query(`CREATE TRIGGER busy BEFORE UPDATE ON ${schema}.copies FOR EACH ROW
    WHEN (NEW.name='${name}') EXECUTE FUNCTION ${schema}.busy()`)
  await db.query('UPDATE '+schema+'.copies SET cpu=cpu')
  const placed=await create()
  assert.notEqual(await owner(placed.tableId),name)
  await db.query(`CREATE TRIGGER all_busy BEFORE UPDATE ON ${schema}.copies FOR EACH ROW EXECUTE FUNCTION ${schema}.busy()`)
  await db.query('UPDATE '+schema+'.copies SET cpu=cpu')
  const busy=await call[1]('/test/tables',{seats})
  assert.equal(busy.status,503)
  assert.equal((await busy.json()).error,'busy')
  const player=players[0]
  await call[1]('/api/password/forgot',{email:player.email})
  const code=(await player.inbox()).at(-1).text.match(/\d{6}/)[0]
  await call[0]('/api/password/reset',{email:player.email,password:'another password',code})
  for(const request of call) assert.equal((await request('/api/invitations',undefined,player.token)).status,401)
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
  const pid=pidOf(name)
  assert.ok(pid)
  const tunnel=open(other,2)
  await state(tunnel)
  process.kill(pid,'SIGSTOP')
  try {
    await until(async()=>(await (await fetch(base(other)+'/test/tables/'+a.tableId)).json()).copy===names[other-1],13000)
    await until(async()=>tunnel.readyState===WebSocket.CLOSED,1600)
  } finally {process.kill(pid,'SIGCONT')}
  const resumed=open(other,0),after=await state(resumed)
  assert.deepEqual(after.hand,accepted.hand)
  assert.equal(after.revision,accepted.revision)
  assert.ok(after.deadlines[1]-Date.now()>27000)
  resumed.close()
})
