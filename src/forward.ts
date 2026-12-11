import {request,type IncomingMessage,type ServerResponse} from 'node:http'
import {connect} from 'node:net'
import type {Duplex} from 'node:stream'

export function forwardHttp(target:URL,req:IncomingMessage,res:ServerResponse) {
  const upstream=request({hostname:target.hostname,port:target.port,path:req.url,method:req.method,headers:req.headers},reply=>{
    res.writeHead(reply.statusCode??502,reply.headers)
    reply.on('error',()=>res.destroy())
    reply.pipe(res)
  })
  upstream.on('error',()=>{
    if(!res.headersSent) res.writeHead(503)
    res.end()
  })
  res.on('close',()=>upstream.destroy())
  req.pipe(upstream)
}

export function forwardSocket(target:URL,req:IncomingMessage,client:Duplex,head:Buffer) {
  const server=connect(Number(target.port),target.hostname,()=>{
    const headers=[]
    for(let i=0;i<req.rawHeaders.length;i+=2) headers.push(req.rawHeaders[i]+': '+req.rawHeaders[i+1])
    server.write(['GET '+req.url+' HTTP/1.1',...headers,'',''].join('\r\n'))
    if(head.length) server.write(head)
    server.pipe(client).pipe(server)
  })
  const close=()=>{server.destroy();client.destroy()}
  for(const socket of [server,client]) {socket.on('error',close);socket.on('close',close)}
}
