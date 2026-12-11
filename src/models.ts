import type {State} from './table.js'
import type {Action} from './rules/game.js'

export type ChooseMove=(state:State,signal:AbortSignal)=>Promise<Action>
export function modelPlayer(name:string,hint:(state:State)=>Action):ChooseMove {
  if(name==='fake') return async state=>hint(state)
  if(name==='fake-illegal') return async()=>({type:'play',cards:[]})
  return async(state,signal)=>{
    const key=process.env.ANTHROPIC_API_KEY
    if(!key) throw Error('ANTHROPIC_API_KEY is required')
    const response=await fetch('https://api.anthropic.com/v1/messages',{
      method:'POST',signal,headers:{'content-type':'application/json','anthropic-version':'2023-06-01','x-api-key':key},
      body:JSON.stringify({model:name,max_tokens:256,
        system:'Play one Guandan action. Reply with only JSON: {"type":"play","cards":[...]}, {"type":"pass"}, or {"type":"tribute" or "returnTribute","card":"..."}. Use only cards in your hand. Your partner sits opposite. The suggested action is legal.',
        messages:[{role:'user',content:JSON.stringify({state,suggested:hint(state)})}]})
    })
    if(!response.ok) throw Error('Model request failed')
    const {content}=await response.json()
    return JSON.parse(content.find((block:{type:string})=>block.type==='text').text)
  }
}
