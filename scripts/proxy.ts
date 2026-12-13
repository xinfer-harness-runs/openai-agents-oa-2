import {createServer} from 'node:http'
import {resolve4} from 'node:dns/promises'
import {forwardHttp,Tunnels} from '../src/forward.js'

let healthy:{target:URL,copy:string}[]=[]
let cursor=0
const tunnels=new Tunnels()
async function discover() {
  try {
    const hosts=process.env.BACKENDS?.split(',')??(await resolve4('server')).map(ip=>ip+':3000')
    const probes=await Promise.all(hosts.map(async host=>{
      try {
        const target=new URL('http://'+host)
        const res=await fetch(new URL('/health',target),{signal:AbortSignal.timeout(700)})
        if(res.ok) return {target,copy:(await res.json()).copy}
      } catch {}
    }))
    healthy=probes.filter(entry=>entry!==undefined)
  } catch {healthy=[]}
  tunnels.retain(new Set(healthy.map(e=>e.target.host)))
  setTimeout(discover,500)
}
function pick(path:string) {
  const name=new URL(path,'http://proxy').searchParams.get('copy')
  return (healthy.find(entry=>entry.copy===name)??healthy[cursor++%healthy.length])?.target
}
const proxy=createServer((req,res)=>{
  const target=pick(req.url??'/')
  if(target) forwardHttp(target,req,res)
  else {res.writeHead(503);res.end()}
})
proxy.on('upgrade',(req,socket,head)=>{
  const target=pick(req.url??'/')
  if(target) tunnels.open(target,req,socket,head)
  else socket.destroy()
})
await discover()
proxy.listen(Number(process.env.PORT??8080))
