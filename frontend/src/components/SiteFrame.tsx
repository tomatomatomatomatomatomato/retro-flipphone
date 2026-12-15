import type { ReactNode } from 'react'
import bunny from '../assets/post-bunny.svg'

const menu = {
  home: '홈', messages: '문자함', customize: '폰꾸미기', credits: '알 관리', game: '미니게임',
}
export type Page = keyof typeof menu

const icons = {
  home: <><path fill="#ffefb2" d="M3 7h10v7H3z"/><path fill="#fe8495" d="M1 8V6h2V4h2V2h2V1h2v1h2v2h2v2h2v2h-3V7h-2V5H6v2H4v1z"/><path fill="#86c8ff" d="M7 10h3v4H7z"/></>,
  messages: <><path fill="#fff5bd" d="M1 3h14v10H1z"/><path fill="#ffcd64" d="M1 3h14L8 9z"/><path fill="#f78b9e" d="M6 7h4v3H6z"/></>,
  customize: <><path fill="#ff93b2" d="M10 4V1h2v4M4 3h8v12H4z"/><path fill="#aff3ff" d="M5 4h6v5H5z"/><path d="M6 11h4m-4 2h4"/></>,
  credits: <><path fill="#fffcef" d="M2 8h1V5h1V3h2V1h4v2h2v2h1v3h1v4h-2v2H4v-2H2z"/><path fill="#ffca42" stroke="#ee9e38" d="M6 7h4v4H6z"/></>,
  game: <><path fill="#c9baff" d="M1 7h1V4h12v3h1v6h-3l-2-2H6l-2 2H1z"/><path d="M3 8h4M5 6v4"/><path stroke="#db447a" d="M10 8h2m0-2h1"/></>,
}

function PixelIcon({ page }: { page: Page }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" width="20" height="20" stroke="#293868"
    strokeWidth="1" shapeRendering="crispEdges">{icons[page]}</svg>
}

function Sidebar({ page, navigate }: { page: Page; navigate: (page: Page) => void }) {
  return <aside className="sidebar">
    <div className="portrait"><img src={bunny} alt="" /></div>
    <div className="menu-title">주 메뉴 <span aria-hidden="true">MENU</span></div>
    <nav aria-label="주 메뉴">
      {(Object.keys(menu) as Page[]).map(key =>
        <button key={key} aria-current={page === key ? 'page' : undefined} onClick={() => navigate(key)}>
          <PixelIcon page={key} />{menu[key]}
        </button>)}
    </nav>
    <div className="binder" aria-hidden="true"><i/><i/><i/><i/></div>
  </aside>
}

export function SiteFrame({ page, navigate, account, children }: {
  page: Page
  navigate: (page: Page) => void
  account: ReactNode
  children: ReactNode
}) {
  return <div className="site-shell" data-page={page}>
    <header className="site-header">
      <PixelIcon page="customize" />
      <h1>레트로 폴더폰 꾸미기</h1>
      <div className="header-account">{account}</div>
    </header>
    <div className="desktop">
      <div className="site-layout">
        <Sidebar page={page} navigate={navigate} />
        {children}
      </div>
    </div>
    <footer className="window-status" aria-hidden="true">
      <span><PixelIcon page={page} />{menu[page]}</span>
      <span className="signal">RETRO PHONE <i/></span>
    </footer>
  </div>
}
