import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Guide, type Translate } from './guide.js'
import { Room } from './room.js'
import {AccountPage,problem,request,type Config} from './account.js'
import {Invitations,LobbyPage} from './lobby.js'
import './style.css'

function Home({ t }: { t: Translate }) {
  const signed=!!localStorage.getItem('session')
  const [busy,setBusy]=useState(false),[error,setError]=useState(0)
  async function start(lobby:boolean){
    setBusy(true)
    try{
      const table=await request(lobby?'/api/tables':'/api/guest',{private:lobby})
      location.assign(lobby?'/tables/'+table.tableId:'/play/'+table.tableId+'?token='+table.seatToken)
    }catch(err){setError(Number(err)||500);setBusy(false)}
  }
  return (
    <main className="home">
      <div className="hero">
        <div className="hero-copy">
          <h1>
            {t('Guandan', '掼蛋')}
            <span aria-hidden="true">{t('掼 蛋', 'Guandan')}</span>
          </h1>
          <p>
            {t(
              'A partnership card game. Play from two to ace with three bots at your table.',
              '四人两队的升级牌局。与三位机器人同桌，从2一路打到A。',
            )}
          </p>
          <div className="home-actions">
            {signed?<><button className="gold" disabled={busy} onClick={()=>start(false)}>{t('Start a table with three bots','和三个机器人开一桌')}</button>
              <button className="secondary" disabled={busy} onClick={()=>start(true)}>{t('Create private table','创建私人牌桌')}</button></>:
              <><a className="primary-link" href="/signin">{t('Sign in','登录')}</a><a href="/signup">{t('Sign up','注册')}</a></>}
            {!!error&&<p role="alert">{problem(error,t)}</p>}
          </div>
        </div>
        <div className="fan" aria-hidden="true">
          {['♠', '♥', '♣'].map((s, i) => (
            <div key={s} className={'poster p' + i}>
              <small>
                {['K', '2', 'A'][i]}
                <br />
                {s}
              </small>
              <b>{s}</b>
              <small>{['K', '2', 'A'][i]}</small>
            </div>
          ))}
        </div>
      </div>
      {signed&&<Invitations t={t}/>}
    </main>
  )
}
function App() {
  const [zh, setZh] = useState(
    () => localStorage.getItem('language') === 'zh-CN',
  )
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  const t: Translate = (en, cn) => (zh ? cn : en)
  const path = location.pathname
  const accountPage=['/signup','/signin','/forgot-password'].includes(path)
  const lobbyPage=path.startsWith('/tables/')
  const [config,setConfig]=useState<Config|null>(null)
  useEffect(()=>{
    if(accountPage||lobbyPage) void request('/api/config').then(setConfig)
  },[accountPage,lobbyPage])
  return (
    <>
      <header>
        <a className="brand" href="/">
          <b aria-hidden="true">♣</b> {t('Guandan', '掼蛋')}
        </a>
        <nav>
          <a href="/about">{t('About', '关于')}</a>
          <button
            onClick={() => {
              localStorage.setItem('language', zh ? 'en' : 'zh-CN')
              setZh(!zh)
            }}
          >
            {zh ? 'English' : '中文'}
          </button>
        </nav>
      </header>
      {accountPage||lobbyPage ? config&&(accountPage?<AccountPage t={t} config={config}/>:<LobbyPage t={t} config={config}/>) : path === '/about' ? (
        <Guide t={t} />
      ) : path.startsWith('/play/') ? (
        <Room t={t} />
      ) : (
        <Home t={t} />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
