import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Home } from './ui/Home'

const ReviewPage = lazy(() => import('./ui/Review').then(m => ({ default: m.ReviewPage })))
const Library = lazy(() => import('./ui/Library').then(m => ({ default: m.Library })))
const Insights = lazy(() => import('./ui/Insights').then(m => ({ default: m.Insights })))
const Practice = lazy(() => import('./ui/Practice').then(m => ({ default: m.Practice })))
const Settings = lazy(() => import('./ui/Settings').then(m => ({ default: m.Settings })))

const NAV = [['/', 'Review'], ['/library', 'Library'], ['/practice', 'Practice'], ['/insights', 'Insights'], ['/settings', 'Settings']] as const
const path = () => location.hash.slice(1) || '/'

class Guard extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError = (error: Error) => ({ error })
  render() {
    return this.state.error ? (
      <div className="page"><h1 className="title">Something broke on this page</h1><p className="mt-3 text-soft">Your games are safe. {this.state.error.message}</p><button className="btn btn-main mt-5" onClick={() => location.reload()}>Reload</button></div>
    ) : this.props.children
  }
}

export function App() {
  const [at, setAt] = useState(path)
  useEffect(() => {
    const f = () => { setAt(path()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const review = at.match(/^\/review\/(.+)$/)
  return (
    <>
      <header className="border-b border-line">
        <nav className="mx-auto flex max-w-[1480px] items-center gap-x-3.5 px-3 sm:gap-x-6 sm:px-6" aria-label="Main">
          <a href="#/" className="flex shrink-0 items-center gap-2 py-3 font-serif text-xl font-semibold tracking-tight"><img src="icon.svg" alt="" className="size-7 rounded" /><span className="hidden md:inline">Postmortem</span></a>
          <div className="scroll -mb-px flex gap-3.5 overflow-x-auto text-sm sm:gap-5 sm:text-[15px]" style={{ scrollbarWidth: 'none' }}>
            {NAV.map(([to, label]) => { const on = to === '/' ? at === '/' || !!review : at === to; return <a key={to} href={`#${to}`} aria-current={on ? 'page' : undefined} className={`border-b-2 py-3.5 transition-colors ${on ? 'border-green text-ink' : 'border-transparent text-soft hover:text-ink'}`}>{label}</a> })}
          </div>
        </nav>
      </header>
      <main><Guard key={at}><Suspense fallback={null}>
        {review ? <ReviewPage id={decodeURIComponent(review[1])} /> : at === '/library' ? <Library /> : at === '/insights' ? <Insights /> : at === '/practice' ? <Practice /> : at === '/settings' ? <Settings /> : <Home />}
      </Suspense></Guard></main>
    </>
  )
}
