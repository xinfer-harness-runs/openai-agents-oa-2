import { WebSocket } from 'ws'
import type { Table } from '../table.js'
import { packetBytes } from './format.js'

export class VoiceRelay {
  constructor(private active=()=>true) {}
  private rooms = new WeakMap<Table, Map<WebSocket, number>>()

  attach(table: Table, seat: number, socket: WebSocket) {
    if (!table.options.roomVoice || table.manual || typeof table.options.seats[seat] !== 'object') {
      socket.close(1008, 'Voice unavailable')
      return
    }
    const peers = this.rooms.get(table) ?? new Map<WebSocket, number>()
    this.rooms.set(table, peers)
    peers.set(socket, seat)
    socket.on('close', () => peers.delete(socket))
    socket.on('message', (data, binary) => {
      if(!this.active()) return socket.terminate()
      if (!binary || !Buffer.isBuffer(data) || data.length !== packetBytes) {
        socket.close(1003, 'Invalid audio packet')
        return
      }
      const packet = Buffer.concat([Buffer.from([seat]), data])
      for (const [peer, listener] of peers) {
        if (listener !== seat && peer.readyState === WebSocket.OPEN && peer.bufferedAmount < packetBytes * 4)
          peer.send(packet)
      }
    })
  }
}
