import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'
import { listen } from '../../src/server.js'
import { api } from '../api.js'

test('private room audio goes only to other human seats at the same enabled table', async t => {
  const app = await listen(0, true)
  t.after(app.close)
  const call = api(app.url)
  async function account() {
    const body = { email: randomUUID()+'@example.org', password: 'password123', displayName: 'Player' }
    await call('/api/signup', body)
    return { ...await (await call('/api/signin', body)).json(), email: body.email }
  }
  const [host, friend] = await Promise.all([account(), account()])
  async function create(roomVoice?: boolean) {
    return (await call('/api/tables', {private: true, roomVoice}, host.token)).json()
  }
  const room = await create()
  const path = '/api/tables/'+room.tableId
  assert.equal((await (await call(path, undefined, host.token)).json()).roomVoice, true)
  const disabled = await create(false)
  assert.equal((await (await call('/api/tables/'+disabled.tableId, undefined, host.token)).json()).roomVoice, false)
  await call(path+'/invite', {email: friend.email}, host.token)
  const joined = await (await call(path+'/join', {}, friend.token)).json()
  async function open(token: string) {
    const ws = new WebSocket(app.url.replace('http:', 'ws:')+'/voice?token='+token)
    await once(ws, 'open')
    return ws
  }
  for (const token of [disabled.seatToken, 'unknown']) {
    assert.equal((await once(await open(token), 'close'))[0], 1008)
  }
  const sender = await open(room.seatToken)
  const receiver = await open(joined.seatToken)
  const other = await open((await create()).seatToken)
  const unexpected: unknown[] = []
  for (const socket of [sender, other]) socket.on('message', data => unexpected.push(data))
  const audio = Buffer.alloc(364, 7)
  const received = once(receiver, 'message')
  sender.send(audio)
  const [message, binary] = await received
  assert.equal(binary, true)
  assert.equal(message[0], 0)
  assert.deepEqual(message.subarray(1), audio)
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.deepEqual(unexpected, [])
})
