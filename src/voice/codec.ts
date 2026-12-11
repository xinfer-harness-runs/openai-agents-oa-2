import { packetBytes, samplesPerPacket } from './format.js'

// Three-bit differential coding. Encoder and decoder advance the same predictor.
// Small differences shrink the step and sustained steep slopes grow it.
class Predictor {
  constructor(public value: number, public step: number) {}
  advance(code: number) {
    const magnitude = code & 3
    const delta = (magnitude + 0.5) * this.step * (code & 4 ? -1 : 1)
    this.value = Math.max(-32768, Math.min(32767, this.value + delta))
    this.step = Math.max(2, Math.min(16384, this.step * [0.8, 0.95, 1.15, 1.65][magnitude]))
    return this.value
  }
}

export function encode(samples: Float32Array): Uint8Array<ArrayBuffer> | null {
  let energy = 0
  for (const x of samples) energy += x*x
  if (energy < samples.length * 0.003 ** 2) return null
  const bytes = new Uint8Array(packetBytes)
  const header = new DataView(bytes.buffer)
  header.setInt16(0, Math.round(Math.max(-1, Math.min(1, samples[0])) * 32767))
  header.setUint16(2, Math.min(16384, Math.max(2, Math.abs(samples[1]-samples[0])*32768)))
  const predictor = new Predictor(header.getInt16(0), header.getUint16(2))
  let bits = 0, pending = 0, offset = 4
  for (const x of samples) {
    const difference = x * 32768 - predictor.value
    const code = Math.min(3, Math.floor(Math.abs(difference)/predictor.step)) | (difference < 0 ? 4 : 0)
    predictor.advance(code)
    pending |= code << bits
    bits += 3
    if (bits >= 8) {
      bytes[offset++] = pending & 255
      pending >>= 8
      bits -= 8
    }
  }
  return bytes
}

export function decode(bytes: Uint8Array) {
  const header = new DataView(bytes.buffer, bytes.byteOffset)
  const predictor = new Predictor(header.getInt16(0), header.getUint16(2))
  const samples = new Float32Array(samplesPerPacket)
  let bits = 0, pending = 0, offset = 4
  for (let i = 0; i < samples.length; i++) {
    if (bits < 3) {
      pending |= bytes[offset++] << bits
      bits += 8
    }
    samples[i] = predictor.advance(pending & 7) / 32768
    bits -= 3
    pending >>= 3
  }
  return samples
}
