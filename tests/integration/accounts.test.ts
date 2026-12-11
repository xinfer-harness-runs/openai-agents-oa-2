import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { listen } from '../../src/server.js'

export function api(url:string) {
  return (path:string,body?:object,token?:string)=>fetch(url+path,{
    method:body?'POST':'GET',body:body && JSON.stringify(body),
    headers:token?{authorization:'Bearer '+token}:{}
  })
}
test('twenty concurrent accounts sign up and sign in within ten seconds per batch',async t=>{
  const app=await listen(0,true)
  t.after(app.close)
  const call=api(app.url)
  const people=Array.from({length:20},(_,i)=>({email:randomUUID()+'@example.org',password:'password123',displayName:'Player '+i}))
  const start=Date.now()
  await Promise.all(people.map(async p=>assert.equal((await call('/api/signup',p)).status,201)))
  assert.ok(Date.now()-start<10000)
  const signed=Date.now()
  const sessions=await Promise.all(people.map(async p=>{
    const r=await call('/api/signin',p)
    assert.equal(r.status,200)
    return r.json()
  }))
  assert.ok(Date.now()-signed<10000)
  const me=sessions[0]
  assert.deepEqual(await (await call('/api/users/'+me.userId,undefined,me.token)).json(),{userId:me.userId,displayName:'Player 0',rating:1500})
  assert.equal((await call('/api/users/'+me.userId)).status,401)
  assert.equal((await call('/api/signup',people[0])).status,409)
  assert.equal((await call('/api/signin',{...people[0],password:'bad'})).status,401)
  assert.equal((await call('/api/signup',{...people[0],password:'short'})).status,400)
  assert.equal((await call('/api/password/forgot',people[0])).status,404)
})
test('email confirmation, five tries, one-use reset and session revocation',async t=>{
  process.env.EMAIL_PROVIDER='test'
  t.after(()=>{delete process.env.EMAIL_PROVIDER})
  const app=await listen(0,true)
  t.after(app.close)
  const call=api(app.url)
  const email=randomUUID()+'@example.org', p={email,password:'password123',displayName:'Lin'}
  const code=async()=>{
    const mail=await (await call('/test/emails?to='+email)).json()
    return mail.at(-1).text.match(/\b\d{6}\b/)[0]
  }
  await call('/api/signup',p)
  assert.equal((await call('/api/signin',p)).status,403)
  let current=await code()
  for(let n=0;n<5;n++) assert.equal((await call('/api/signup/confirm',{email,code:'wrong'})).status,400)
  assert.equal((await call('/api/signup/confirm',{email,code:current})).status,400)
  await call('/api/signup',p)
  current=await code()
  assert.equal((await call('/api/signup/confirm',{email,code:current})).status,200)
  assert.equal((await call('/api/signup/confirm',{email,code:current})).status,400)
  const session=await (await call('/api/signin',p)).json()
  await call('/api/password/forgot',{email})
  assert.equal((await call('/api/password/reset',{email,code:await code(),password:'a new password'})).status,200)
  assert.equal((await call('/api/signin',p)).status,401)
  assert.equal((await call('/api/users/'+session.userId,undefined,session.token)).status,401)
  assert.equal((await call('/api/signin',{email,password:'a new password'})).status,200)
})
test('Turnstile gates public credentials before validation',async t=>{
  process.env.TURNSTILE_SITE_KEY='site'
  process.env.TURNSTILE_SECRET_KEY='secret'
  t.after(()=>{delete process.env.TURNSTILE_SITE_KEY;delete process.env.TURNSTILE_SECRET_KEY})
  const original=fetch
  t.mock.method(globalThis,'fetch',async (url:string,init:RequestInit)=>
    String(url).includes('challenges.cloudflare.com')?Response.json({success:String(init.body).includes('response=accepted')}):original(url,init))
  const app=await listen(0,true)
  t.after(app.close)
  const call=api(app.url)
  for(const path of ['signup','signin']) {
    assert.equal((await call('/api/'+path,{})).status,403)
    assert.equal((await call('/api/'+path,{turnstileToken:'denied'})).status,403)
  }
  assert.equal((await call('/api/signup',{turnstileToken:'accepted'})).status,400)
})
