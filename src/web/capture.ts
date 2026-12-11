import { encode } from '../voice/codec.js'
import { samplesPerPacket, sampleRate as speechRate } from '../voice/format.js'

declare const sampleRate: number
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class MicrophoneProcessor extends AudioWorkletProcessor {
  private frame = new Float32Array(samplesPerPacket)
  private count = 0
  private phase = 0

  process(inputs: Float32Array[][]) {
    const channel = inputs[0]?.[0]
    if (channel) for (const value of channel) {
      // The upstream low-pass filter removes frequencies above the speech band.
      this.phase += speechRate
      if (this.phase < sampleRate) continue
      this.phase -= sampleRate
      this.frame[this.count++] = value
      if (this.count === samplesPerPacket) {
        const packet = encode(this.frame)
        if (packet) this.port.postMessage(packet.buffer, [packet.buffer])
        this.count = 0
      }
    }
    return true
  }
}
registerProcessor('room-microphone', MicrophoneProcessor)
