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
