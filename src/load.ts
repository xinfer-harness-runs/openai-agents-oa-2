import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {availableParallelism,cpus,freemem,totalmem} from 'node:os'

function containerCgroup() {
  if(process.env.CGROUP_ROOT) return process.env.CGROUP_ROOT
  if(existsSync('/.dockerenv') || existsSync('/run/.containerenv')) return '/sys/fs/cgroup'
  return ''
}

export class LoadMeter {
  private samples:{time:number,used:number,total:number}[]=[]
  constructor(private dir=containerCgroup()) {}
  private read(name:string) {
    if(!this.dir) return ''
    try {return readFileSync(join(this.dir,name),'utf8').trim()} catch {return ''}
  }
  sample(time=performance.now()) {
    const quotaPair=this.read('cpu.max')||[this.read('cpu/cpu.cfs_quota_us'),this.read('cpu/cpu.cfs_period_us')].join(' ')
    const [quota,period]=quotaPair.split(' ').map(Number)
    const usage=this.read('cpu.stat').match(/^usage_usec (\d+)/m)?.[1]
    const nanos=usage?undefined:this.read('cpuacct/cpuacct.usage')
    let used=0,total=0
    if(usage || nanos) {
      used=usage?Number(usage)/1000:Number(nanos)/1000000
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
    const limit=Number(this.read('memory.max')||this.read('memory/memory.limit_in_bytes'))
    const current=this.read('memory.current')||this.read('memory/memory.usage_in_bytes')
    return {cpu:total>first.total?Math.max(0,(used-first.used)/(total-first.total)):0,
      memory:current?Number(current)/(limit>0?Math.min(limit,totalmem()):totalmem()):1-freemem()/totalmem()}
  }
}
