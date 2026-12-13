// A 120 ms mono packet, independently decodable after a pause or lost connection.
export const sampleRate = 8000
export const samplesPerPacket = 960
export const packetBytes = 4 + samplesPerPacket * 3 / 8
