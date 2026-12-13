import {spawn} from 'node:child_process'

const port=Number(process.env.PORT??8080)
const children=[]
function launch(script,settings) {
  const child=spawn(process.execPath,['dist/'+script+'.js'],{stdio:'inherit',env:{...process.env,...settings}})
  children.push(child)
  return child
}
const hosts=[1,2].map(n=>{
  const address='127.0.0.1:'+(port+n)
  const name='local-'+(port+n)
  const child=launch('server',{COPY_NAME:name,COPY_ADDRESS:address,PORT:String(port+n)})
  console.log(name+' pid='+child.pid)
  return address
})
launch('proxy',{PORT:String(port),BACKENDS:hosts.join(',')})
for(const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>children.forEach(child=>child.kill()))
