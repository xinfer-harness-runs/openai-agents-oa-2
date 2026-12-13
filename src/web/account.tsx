import {useEffect,useRef,useState,type FormEvent} from 'react'
import type {Translate} from './guide.js'

export async function request(path:string,body?:object) {
  const token=localStorage.getItem('session')
  const res=await fetch(path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)})
  if(!res.ok){
    if(res.status===401 && token){
      localStorage.removeItem('session')
      location.assign('/signin')
    }
    throw res.status
  }
  return res.json()
}
export function problem(status:number,t:Translate) {
  switch(status){
    case 401:return t('Check your email and password.','请检查邮箱和密码。')
    case 403:return t('Access denied. Check your verification and account.','访问被拒绝，请检查验证和账户。')
    case 404:return t('Account or table not found.','未找到账户或牌桌。')
    case 409:return t('That email or seat is already in use.','该邮箱或座位已被使用。')
    case 429:return t('Invitation limit reached. Try again later.','邀请次数已达上限，请稍后再试。')
    default:return t('Check your details and try again.','请检查输入的信息后重试。')
  }
}
export type Config={email:boolean,siteKey:string|null}
type WidgetAPI={render:(el:HTMLElement,options:object)=>string,remove:(id:string)=>void}
declare global {interface Window {turnstile?:WidgetAPI}}
let script:Promise<void>|undefined
export function Challenge({siteKey,onToken,language}:{siteKey:string,onToken:(value:string)=>void,language:string}){
  const el=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    let active=true,id:string|undefined
    onToken('')
    script??=new Promise<void>((resolve,reject)=>{
      const tag=document.createElement('script')
      tag.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      tag.onload=()=>resolve()
      tag.onerror=()=>{script=undefined;reject(Error('Widget unavailable'))}
      document.head.append(tag)
    })
    void script.then(()=>{
      if(active && el.current) id=window.turnstile!.render(el.current,{sitekey:siteKey,language,callback:onToken,'expired-callback':()=>onToken(''),'error-callback':()=>onToken('')})
    }).catch(()=>onToken(''))
    return ()=>{active=false;if(id!==undefined) window.turnstile?.remove(id)}
  },[siteKey,language,onToken])
  return <div ref={el}/>
}
export function AccountPage({t,config}:{t:Translate,config:Config}){
  const path=location.pathname,signup=path==='/signup',forgot=path==='/forgot-password'
  const [email,setEmail]=useState(''),[second,setSecond]=useState(false),[busy,setBusy]=useState(false)
  const [error,setError]=useState(0),[token,setToken]=useState(''),[attempt,setAttempt]=useState(0)
  const title=signup?t('Sign up','注册'):forgot?t('Reset password','重置密码'):t('Sign in','登录')
  const submitLabel=second&&signup?t('Confirm','确认'):forgot&&!second?t('Send code','发送验证码'):title
  const challenge=!second && config.siteKey
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true);setError(0)
    const endpoint=signup?(second?'signup/confirm':'signup'):forgot?(second?'password/reset':'password/forgot'):'signin'
    try{
      const result=await request('/api/'+endpoint,{...fields,email,turnstileToken:token})
      if(!signup&&!forgot){
        localStorage.setItem('session',result.token)
        const next=sessionStorage.getItem('afterSignIn')
        sessionStorage.removeItem('afterSignIn')
        location.assign(next?.startsWith('/tables/')?next:'/')
      } else if(!second && (forgot||config.email)) setSecond(true)
      else location.assign('/signin')
    } catch(err){setError(Number(err)||500)}
    finally{setBusy(false);setAttempt(n=>n+1)}
  }
  if(forgot&&!config.email) return <main className="account"><a href="/signin">{t('Sign in','登录')}</a></main>
  return <main className="account"><section className="sheet">
    <h1>{title}</h1>
    {second&&<p>{t('Enter the six-digit code sent to ','请输入发送到以下邮箱的六位验证码：')}{email}</p>}
    <form onSubmit={submit}>
      {!second&&<label>{t('Email','邮箱')}<input type="email" name="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>}
      {second&&<label>{t('Code','验证码')}<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required/></label>}
      {(!second&&!forgot||second&&forgot)&&<label>{second?t('New password','新密码'):t('Password','密码')}
        <input type="password" name="password" required minLength={signup||forgot?8:1} autoComplete={signup||forgot?'new-password':'current-password'}/></label>}
      {signup&&!second&&<label>{t('Display name','昵称')}<input name="displayName" autoComplete="nickname" required maxLength={80}/></label>}
      {challenge&&<Challenge key={attempt} siteKey={challenge} language={document.documentElement.lang} onToken={setToken}/>}
      <button className="gold" disabled={busy||!!challenge&&!token}>{submitLabel}</button>
      {!!error&&<p role="alert">{problem(error,t)}</p>}
    </form>
    <div className="links">
      <a href={signup||forgot?'/signin':'/signup'}>{signup||forgot?t('Sign in','登录'):t('Sign up','注册')}</a>
      {config.email&&!signup&&!forgot&&<a href="/forgot-password">{t('Forgot password?','忘记密码？')}</a>}
    </div>
  </section></main>
}
