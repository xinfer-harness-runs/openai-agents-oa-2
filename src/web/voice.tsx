import { useEffect, useState } from 'react'
import type { Translate } from './guide.js'
import { decode } from '../voice/codec.js'
import { packetBytes, sampleRate } from '../voice/format.js'

// The seating click and the two table routes share a document and audio context.
class RoomAudio {
  private context = new AudioContext()
  private volume = this.context.createGain()
  private stream?: MediaStream
  private socket?: WebSocket
  private preparing?: Promise<void>
  private seatToken?: string
  private retry?: ReturnType<typeof setTimeout>
  private nextPlay = new Map<number, number>()
  muted = false
  level = 100

  constructor() {
    this.volume.connect(this.context.destination)
  }

  prepare() {
    void this.context.resume().catch(()=>{})
    return this.preparing ??= this.capture()
  }

  private async capture() {
    const stream = await navigator.mediaDevices.getUserMedia({audio:{
      channelCount:1, echoCancellation:true, noiseSuppression:true, autoGainControl:true
    }})
    if (this.context.state === 'closed') {
      stream.getTracks().forEach(track => track.stop())
      throw Error('Capture cancelled')
    }
    this.stream = stream
    await this.context.audioWorklet.addModule('/capture.js')
    const input = this.context.createMediaStreamSource(stream)
    const filter = this.context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 3400
    const processor = new AudioWorkletNode(this.context, 'room-microphone', {outputChannelCount:[1]})
    input.connect(filter).connect(processor).connect(this.context.destination)
    processor.port.onmessage = ({data}) => {
      const ws = this.socket
      if (!this.muted && ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < packetBytes)
        ws.send(data)
    }
  }

  connect(token: string) {
    if (this.seatToken === token) return
    this.seatToken = token
    const open = () => {
      const url = new URL('/voice', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      url.searchParams.set('token', token)
      const socket = this.socket = new WebSocket(url)
      socket.binaryType = 'arraybuffer'
      socket.onmessage = ({data}) => {
        if (!(data instanceof ArrayBuffer) || data.byteLength !== packetBytes + 1 || this.context.state !== 'running') return
        const bytes = new Uint8Array(data)
        const samples = decode(bytes.subarray(1))
        const buffer = this.context.createBuffer(1, samples.length, sampleRate)
        buffer.copyToChannel(samples, 0)
        const source = this.context.createBufferSource()
        source.buffer = buffer
        source.connect(this.volume)
        const now = this.context.currentTime
        const next = this.nextPlay.get(bytes[0]) ?? 0
        if (next > now + 0.35) return
        const start = next > now ? next : now + 0.03
        source.start(start)
        this.nextPlay.set(bytes[0], start + buffer.duration)
      }
      socket.onclose = e => {
        if (this.seatToken === token && e.code !== 1008) this.retry = setTimeout(open, 800)
      }
    }
    open()
  }

  mute(muted: boolean) {
    this.muted = muted
    this.stream?.getAudioTracks().forEach(track => {track.enabled = !muted})
  }

  setLevel(value: number) {
    this.level = value
    this.volume.gain.value = value / 100
  }

  close() {
    this.seatToken = undefined
    clearTimeout(this.retry)
    this.socket?.close()
    this.stream?.getTracks().forEach(track => track.stop())
    void this.context.close()
  }
}

let current: RoomAudio | undefined
export function leaveVoice() {
  current?.close()
  current = undefined
}
window.addEventListener('pagehide', leaveVoice)
window.addEventListener('pageshow', e => {if (e.persisted) location.reload()})

export async function prepareVoice() {
  try {
    current ??= new RoomAudio()
    await current.prepare()
    return current
  } catch {
    leaveVoice()
    throw new MicrophoneError()
  }
}
export class MicrophoneError extends Error {}
export const microphoneMessage = (t: Translate) =>
  t('Room voice needs the microphone. Allow microphone access and try again.', '房间语音需要麦克风。请允许使用麦克风后重试。')

export function VoiceControls({token,t}:{token:string,t:Translate}) {
  const [muted,setMuted] = useState(current?.muted ?? false)
  const [volume,setVolume] = useState(current?.level ?? 100)
  const [error,setError] = useState(false)
  const [attempt,setAttempt] = useState(0)
  useEffect(()=>{
    let live = true
    void prepareVoice().then(room=>{
      if (live) room.connect(token)
    }).catch(()=>{if(live) setError(true)})
    const resume = () => {void current?.prepare().catch(()=>{})}
    window.addEventListener('click', resume)
    return ()=>{
      live = false
      window.removeEventListener('click', resume)
    }
  },[token,attempt])
  return <div className="voice-controls">
    <button type="button" aria-pressed={muted} onClick={()=>{current?.mute(!muted);setMuted(!muted)}}>{t('Mute','静音')}</button>
    <label>{t('Room volume','房间音量')}<input type="range" min="0" max="100" step="1" value={volume}
      onChange={e=>{const value=e.target.valueAsNumber;current?.setLevel(value);setVolume(value)}}/></label>
    {error&&<div role="alert">{microphoneMessage(t)} <button onClick={()=>{setError(false);setAttempt(n=>n+1)}}>{t('Retry','重试')}</button></div>}
  </div>
}
