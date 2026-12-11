import { useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Guide, type Translate } from './guide.js'
import { Room } from './room.js'
import './style.css'

function Home({ t }: { t: Translate }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false)
  async function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const displayName = new FormData(e.currentTarget).get('name')
    setBusy(true)
    try {
      const res = await fetch('/api/guest', {
        method: 'POST',
        body: JSON.stringify({ displayName }),
      })
      if (!res.ok) throw Error()
      const table = await res.json()
      location.assign('/play/' + table.tableId + '?token=' + table.seatToken)
    } catch {
      setBusy(false)
      setError(true)
    }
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
          <form onSubmit={start}>
            <label>
              {t('Display name', '昵称')}
              <input
                name="name"
                maxLength={80}
                autoComplete="nickname"
                placeholder={t('Your name', '你的昵称')}
              />
            </label>
            <button className="gold" disabled={busy}>
              {t('Start a table with three bots', '和三个机器人开一桌')}{' '}
              <span aria-hidden="true">↗</span>
            </button>
            {error && (
              <p role="alert">
                {t(
                  'Could not start the table. Try again.',
                  '开桌失败，请重试。',
                )}
              </p>
            )}
          </form>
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
      {path === '/about' ? (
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
