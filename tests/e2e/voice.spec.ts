import { test, expect } from './fixtures.js'
import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'

declare global {
  interface Window {
    denyMic: boolean
    micRequests: number
    micLevel: GainNode
    outputLevel: (frequency: number) => number
  }
}

// Two distinguishable synthetic microphones. Measure the signal at the audio
// destination so a successful WebSocket send alone cannot pass the test.
async function player(page: Page, frequency: number) {
  const email = randomUUID()+'@example.org'
  const data = {email, password:'cardtable', displayName:'Player '+frequency}
  await page.request.post('/api/signup',{data})
  const {token} = await (await page.request.post('/api/signin',{data})).json()
  await page.addInitScript(({frequency, token}) => {
    localStorage.setItem('session', token)
    window.micRequests = 0
    navigator.mediaDevices.getUserMedia = async () => {
      window.micRequests++
      if (window.denyMic) throw new DOMException('Denied', 'NotAllowedError')
      const ctx = new AudioContext()
      const tone = ctx.createOscillator()
      tone.frequency.value = frequency
      const gain = window.micLevel = ctx.createGain()
      gain.gain.value = 0.25
      const mic = ctx.createMediaStreamDestination()
      tone.connect(gain).connect(mic)
      tone.start()
      await ctx.resume()
      return mic.stream
    }
    const taps: AnalyserNode[] = []
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function(this: AudioNode, ...args: any[]) {
      if (args[0] === this.context.destination) {
        const tap = this.context.createAnalyser()
        tap.smoothingTimeConstant = 0
        connect.call(this, tap as any)
        taps.push(tap)
      }
      return Reflect.apply(connect, this, args)
    } as typeof connect
    window.outputLevel = hz => Math.max(-180, ...taps.map(tap => {
      const bins = new Float32Array(tap.frequencyBinCount)
      tap.getFloatFrequencyData(bins)
      return bins[Math.round(hz * tap.fftSize / tap.context.sampleRate)]
    }))
  }, {frequency, token})
  await page.goto('/')
  return email
}

test('two microphones reach only the other player in lobby and play, with local mute and volume', async ({page, browser}) => {
  const friend = await browser.newPage()
  try {
    const [, email] = await Promise.all([player(page,440), player(friend,880)])
    const create = page.getByRole('button',{name:'Create private table'})
    await expect(page.getByRole('checkbox',{name:'Room voice'})).toBeChecked({timeout:2000})
    await page.evaluate(()=>{window.denyMic=true})
    await create.click()
    await expect(page.getByRole('alert')).toHaveText(/^Room voice needs the microphone/)
    await expect(page).toHaveURL(/\/$/)
    await page.evaluate(()=>{window.denyMic=false})
    await create.click()
    await page.getByLabel('Invite by email').fill(email)
    await page.getByRole('button',{name:'Invite',exact:true}).click()
    await friend.getByRole('list',{name:'Invitations'}).getByRole('link').click()
    const join = friend.getByRole('button',{name:'Join'})
    await friend.evaluate(()=>{window.denyMic=true})
    await join.click()
    await expect(friend.getByRole('alert')).toHaveText(/^Room voice needs the microphone/)
    await expect(friend.getByRole('list',{name:'seats'})).not.toContainText('Player 880')
    await friend.evaluate(()=>{window.denyMic=false})
    await join.click()
    const level = (p:Page,hz:number)=>p.evaluate(h=>window.outputLevel(h),hz)
    await expect.poll(()=>level(page,880)).toBeGreaterThan(-32)
    await expect.poll(()=>level(friend,440)).toBeGreaterThan(-32)
    expect(await level(page,440)).toBeLessThan(-45)
    await friend.getByRole('button',{name:'Mute'}).click()
    await expect.poll(()=>level(page,880)).toBeLessThan(-70)
    await expect.poll(()=>level(friend,440)).toBeGreaterThan(-32)
    const slider = page.getByRole('slider',{name:'Room volume'})
    await slider.fill('50')
    await page.getByRole('button',{name:'Add bot'}).click()
    await page.getByRole('button',{name:'Add bot'}).click()
    await page.getByRole('button',{name:'Start match'}).click()
    await Promise.all([page,friend].map(p=>p.waitForURL('**/play/**')))
    await expect(slider).toHaveValue('50')
    await expect(friend.getByRole('button',{name:'Mute'})).toHaveAttribute('aria-pressed','true')
    await friend.getByRole('button',{name:'Mute'}).click()
    await expect.poll(()=>level(page,880)).toBeGreaterThan(-38)
    await expect.poll(()=>level(friend,440)).toBeGreaterThan(-32)
    await slider.fill('0')
    await expect.poll(()=>level(page,880)).toBeLessThan(-70)
    await page.getByRole('button',{name:'中文'}).click()
    await expect(page.getByRole('slider',{name:'房间音量'})).toHaveValue('0')
    await expect(page.getByRole('button',{name:'静音'})).toBeVisible()
  } finally { await friend.close() }
})

test('a private table with room voice off never opens the microphone', async ({page}) => {
  await player(page,440)
  await page.getByRole('checkbox',{name:'Room voice'}).uncheck()
  await page.getByRole('button',{name:'Create private table'}).click()
  await expect(page.getByRole('list',{name:'seats'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Mute'})).toHaveCount(0)
  expect(await page.evaluate(()=>window.micRequests)).toBe(0)
})
