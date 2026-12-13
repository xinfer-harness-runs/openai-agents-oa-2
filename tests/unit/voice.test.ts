import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encode, decode } from '../../src/voice/codec.js'
import { samplesPerPacket, sampleRate } from '../../src/voice/format.js'

test('quiet frames produce no packet and voiced frames preserve the waveform within the wire budget', () => {
  const input = new Float32Array(samplesPerPacket)
  assert.equal(encode(input), null)
  assert.equal(encode(input.fill(0.0001)), null)
  for (let i = 0; i < input.length; i++)
    input[i] = 0.3 * Math.sin(2*Math.PI*i*440/sampleRate) + 0.09 * Math.sin(2*Math.PI*i*900/sampleRate)
  const packet = encode(input)!
  assert.ok((packet.byteLength + 100) * 8 * sampleRate / input.length <= 32000)
  const output = decode(packet)
  assert.equal(output.length, input.length)
  const mse = output.reduce((sum, x, i) => sum + (input[i]-x)**2, 0)/input.length
  assert.ok(Math.sqrt(mse) < 0.05, 'decoded voice follows the microphone waveform')
})
