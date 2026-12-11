import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {availableParallelism,cpus,freemem,totalmem} from 'node:os'

export class LoadMeter {
  private samples:{time:number,used:number,total:number}[]=[]
  constructor(private dir='/sys/fs/cgroup') {}
  private read(name:string) {
    try {return readFileSync(join(this.dir,name),'utf8').trim()} catch {return ''}
  }
  sample(time=performance.now()) {
    const [quota,period]=this.read('cpu.max').split(' ').map(Number)
    const usage=this.read('cpu.stat').match(/^usage_usec (\d+)/m)?.[1]
    let used=0,total=0
    if(usage) {
      used=Number(usage)/1000
      total=time*(quota>0?quota/period:availableParallelism())
    } else {
      for(const {times} of cpus()){
        total+=Object.values(times).reduce((a,b)=>a+b,0)
        used+=times.user+times.nice+times.sys+times.irq
      }
    }
    this.samples.push({time,used,total})
    while(this.samples.length>1 && this.samples[1].time<=time-5000) this.samples.shift()
    const first=this.samples[0]
    const limit=Number(this.read('memory.max')),current=this.read('memory.current')
    return {cpu:total>first.total?Math.max(0,(used-first.used)/(total-first.total)):0,
      memory:current?Number(current)/(limit>0?limit:totalmem()):1-freemem()/totalmem()}
  }
}
