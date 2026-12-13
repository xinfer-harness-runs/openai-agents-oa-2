import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {LoadMeter} from '../../src/load.js'

test('five-second CPU window and memory include the whole limited cgroup',t=>{
  const dir=mkdtempSync(join(tmpdir(),'meter-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const put=(key:string,value:string)=>writeFileSync(join(dir,key),value)
  put('cpu.max','200000 100000')
  put('memory.max','1000')
  put('memory.current','875')
  put('cpu.stat','usage_usec 1000000')
  const meter=new LoadMeter(dir)
  meter.sample(0)
  put('cpu.stat','usage_usec 5000000')
  meter.sample(4000)
  put('cpu.stat','usage_usec 7000000')
  assert.deepEqual(meter.sample(5000),{cpu:0.6,memory:0.875})
})

test('legacy cgroup accounting uses nanoseconds and the configured CPU quota',t=>{
  const dir=mkdtempSync(join(tmpdir(),'meter-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  for(const subdir of ['cpu','cpuacct','memory']) mkdirSync(join(dir,subdir))
  const put=(key:string,value:string)=>writeFileSync(join(dir,key),value)
  put('cpu/cpu.cfs_quota_us','50000')
  put('cpu/cpu.cfs_period_us','100000')
  put('cpuacct/cpuacct.usage','5000000000')
  put('memory/memory.limit_in_bytes','1000')
  put('memory/memory.usage_in_bytes','420')
  const meter=new LoadMeter(dir)
  meter.sample(0)
  put('cpuacct/cpuacct.usage','6000000000')
  assert.deepEqual(meter.sample(5000),{cpu:0.4,memory:0.42})
})
