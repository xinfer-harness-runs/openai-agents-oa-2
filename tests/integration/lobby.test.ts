import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {listen} from '../../src/server.js'
import {api} from '../api.js'
import {finishFirstHand} from '../hand-fixture.js'
import {deck} from '../../src/rules/cards.js'

test('private invitations, seat ownership, start and mixed match record',async t=>{
  const app=await listen(0,true)
  t.after(app.close)
  const call=api(app.url)
  async function account(displayName:string){
    const p={email:randomUUID()+'@example.org',password:'password123',displayName}
    await call('/api/signup',p)
    return {...await (await call('/api/signin',p)).json(),email:p.email}
  }
  const [owner,guest]=await Promise.all([account('Host'),account('Guest')])
  assert.equal((await call('/api/guest',{})).status,401)
  assert.equal((await call('/api/tables',{private:true})).status,401)
  const table=await (await call('/api/tables',{private:true},owner.token)).json()
  assert.equal(table.seat,0)
  const path='/api/tables/'+table.tableId
  assert.equal((await call(path+'/join',{},guest.token)).status,403)
  assert.equal((await call(path+'/start',{},owner.token)).status,409)
  assert.equal((await call(path+'/invite',{email:owner.email},guest.token)).status,403)
  assert.equal((await call(path+'/invite',{email:guest.email},owner.token)).status,200)
  assert.deepEqual(await (await call('/api/invitations',undefined,guest.token)).json(),[{tableId:table.tableId,creatorId:owner.userId,creatorName:'Host'}])
  const joined=await (await call(path+'/join',{},guest.token)).json()
  assert.equal(joined.seat,1)
  assert.deepEqual(await (await call(path+'/join',{},guest.token)).json(),joined)
  for(const [i,kind] of [[2,'model'],[3,'bot']]) assert.equal((await call(path+'/seats/'+i+'/ai',{kind},owner.token)).status,200)
  assert.equal((await call(path+'/seats/2/ai',{kind:'bot'},owner.token)).status,409)
  const {matchId}=await (await call(path+'/start',{},owner.token)).json()
  const m=await (await call('/api/matches/'+matchId,undefined,owner.token)).json()
  assert.equal(m.rated,false)
  assert.deepEqual(m.seats.map((s:any)=>s.kind),['user','user','model','bot'])
  assert.equal(m.status,'playing')
  assert.deepEqual(await (await call('/api/invitations',undefined,guest.token)).json(),[])
})

test('a match played by four account tokens awards team Elo exactly once',async t=>{
  const app=await listen(0,true)
  t.after(app.close)
  const call=api(app.url)
  const players=await Promise.all(Array.from({length:4},async()=>{
    const p={email:randomUUID()+'@example.org',displayName:'Player',password:'cardtable'}
    await call('/api/signup',p)
    return (await call('/api/signin',p)).json()
  }))
  const table=await (await call('/test/tables',{seats:players.map(({userId})=>({userId})),levels:['A','2'],firstLeader:0,deck:deck()})).json()
  assert.ok(table.matchId)
  await call('/test/tables/'+table.tableId+'/start',{})
  await finishFirstHand(app.url,table.seatTokens)
  const m=await (await call('/api/matches/'+table.matchId,undefined,players[0].token)).json()
  assert.equal(m.status,'finished')
  assert.equal(m.winner,0)
  assert.equal(m.rated,true)
  for (const [i,p] of players.entries()) {
    const after=i%2?1484:1516
    assert.deepEqual(m.ratingChanges.find((x:any)=>x.userId===p.userId),{userId:p.userId,before:1500,after})
    assert.equal((await (await call('/api/users/'+p.userId,undefined,p.token)).json()).rating,after)
  }
})
test('the seventeenth invitation email creates neither an email nor an invitation',async t=>{
  process.env.EMAIL_PROVIDER='test'
  t.after(()=>{delete process.env.EMAIL_PROVIDER})
  const app=await listen(0,true)
  t.after(app.close)
  const call=api(app.url)
  async function signup(){
    const email=randomUUID()+'@example.org',p={email,password:'longpassword',displayName:'Table host'}
    await call('/api/signup',p)
    const [mail]=await (await call('/test/emails?to='+email)).json()
    await call('/api/signup/confirm',{email,code:mail.text.match(/\d{6}/)[0]})
    return {...await (await call('/api/signin',p)).json(),email}
  }
  const [host,guest,other]=await Promise.all([signup(),signup(),signup()])
  const {tableId}=await (await call('/api/tables',{private:true},host.token)).json()
  const invite=(email:string)=>call('/api/tables/'+tableId+'/invite',{email},host.token)
  for(let i=0;i<16;i++) assert.equal((await invite(guest.email)).status,200)
  assert.equal((await invite(other.email)).status,429)
  const mails=await (await call('/test/emails?to='+guest.email)).json()
  assert.equal(mails.length,17)
  assert.ok(mails.at(-1).text.includes('/tables/'+tableId))
  assert.ok(mails.at(-1).text.includes('Table host'))
  assert.deepEqual(await (await call('/api/invitations',undefined,other.token)).json(),[])
})
test('invitation human check follows authentication and precedes table lookup',async t=>{
  process.env.EMAIL_PROVIDER='test'
  process.env.TURNSTILE_SITE_KEY='site'
  process.env.TURNSTILE_SECRET_KEY='secret'
  t.after(()=>{delete process.env.EMAIL_PROVIDER;delete process.env.TURNSTILE_SITE_KEY;delete process.env.TURNSTILE_SECRET_KEY})
  const original=fetch
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>String(url).includes('challenges.cloudflare.com')
    ?Response.json({success:String(init.body).includes('response=accepted')}):original(url,init))
  const app=await listen(0,true)
  t.after(app.close)
  const call=api(app.url),p={email:randomUUID()+'@example.org',password:'longpassword',displayName:'Host',turnstileToken:'accepted'}
  await call('/api/signup',p)
  const [mail]=await (await call('/test/emails?to='+p.email)).json()
  await call('/api/signup/confirm',{email:p.email,code:mail.text.match(/\d{6}/)[0]})
  const {token}=await (await call('/api/signin',p)).json()
  const path='/api/tables/missing/invite'
  assert.equal((await call(path,{})).status,401)
  assert.equal((await call(path,{},token)).status,403)
  assert.equal((await call(path,p,token)).status,404)
})
