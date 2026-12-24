import type { CoachId } from '../chess/coach'

/** Original vector portraits, drawn for this app. */
export function Portrait({ id, size = 56 }: { id: CoachId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden className="shrink-0 rounded-lg">
      {id === 'cat' && <>
        <rect width="96" height="96" fill="#46383f" />
        <path d="M14 96c2-22 14-32 34-32s32 10 34 32z" fill="#17151a" />
        <path d="M22 16l15 15h22l15-15c5 13 6 25 3 36-4 14-15 22-29 22s-25-8-29-22c-3-11-2-23 3-36z" fill="#1f1c23" />
        <path d="M26 25l8 9-9 6zM70 25l-8 9 9 6z" fill="#6d4a55" />
        <path d="M27 48c5-7 12-7 16 0-5 5-12 5-16 0zM53 48c4-7 11-7 16 0-4 5-11 5-16 0z" fill="#d9c04a" />
        <path d="M35 43.5c1.8 3 1.8 6 0 8.5-1.8-2.5-1.8-5.5 0-8.5zM61 43.5c1.8 3 1.8 6 0 8.5-1.8-2.5-1.8-5.5 0-8.5z" fill="#121014" />
        <path d="M25 42l18 3M71 42l-18 3" stroke="#17151a" strokeWidth="3" strokeLinecap="round" />
        <path d="M45 57h6l-3 3.5z" fill="#a56a75" />
        <path d="M48 60.5c-2 4-7 4.5-11 2M48 60.5c2 4 8 4 12-1" fill="none" stroke="#8d8791" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M30 58l-16-2M30 62l-15 3M66 58l16-2M66 62l15 3" stroke="#77717c" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M33 74c10 5 20 5 30 0l1 6c-11 5-21 5-32 0z" fill="#7d3340" /><circle cx="48" cy="82" r="4" fill="#d9c04a" />
      </>}
      {id === 'master' && <>
        <rect width="96" height="96" fill="#a7552f" />
        <path d="M10 96c3-19 16-26 38-26s35 7 38 26z" fill="#22323d" /><path d="M39 66h18v10l-9 8-9-8z" fill="#c98f6b" />
        <path d="M34 72l14 13-9 7zM62 72L48 85l9 7z" fill="#f0e6d2" />
        <path d="M28 38c0-16 8-23 20-23s20 7 20 23c0 18-8 32-20 32S28 56 28 38z" fill="#dca67f" />
        <path d="M25 40c-4-20 6-31 22-31 9 0 13 3 16 3 6 0 10-3 10-3 2 11 1 21-3 31-2-8-5-12-9-14-8 3-20 3-27 0-4 3-7 7-9 14z" fill="#3a241a" />
        <path d="M33 35l10-3M53 32l10 3" stroke="#3a241a" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="39" cy="42" r="2.7" fill="#22181a" /><circle cx="57" cy="42" r="2.7" fill="#22181a" />
        <path d="M48 43l-3 9h5" fill="none" stroke="#b27b56" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M37 55c7 3 15 3 22 0-1 8-5 11-11 11s-10-3-11-11z" fill="#6b2320" /><path d="M39 56.5c6 1.8 12 1.8 18 0l-.6 2.6c-5.5 1.5-11.5 1.5-16.8 0z" fill="#fff" />
      </>}
      {id === 'grandmaster' && <>
        <rect width="96" height="96" fill="#54626b" />
        <path d="M10 96c3-19 16-26 38-26s35 7 38 26z" fill="#1c2226" /><path d="M40 64h16v11l-8 7-8-7z" fill="#b8917a" />
        <path d="M36 71l12 13 12-13 4 3-16 22-16-22z" fill="#e8e6de" /><path d="M45 82h6l3 14H42z" fill="#5f2a2f" />
        <path d="M29 38c0-15 8-22 19-22s19 7 19 22c0 19-8 33-19 33S29 57 29 38z" fill="#cfa78d" />
        <path d="M27 41c-3-18 5-28 21-28s24 10 21 28c-2-7-3-12-6-16-9 2-19 0-25-4-4 5-9 10-11 20z" fill="#c9cbc8" />
        <path d="M30 51c2 15 8 23 18 23s16-8 18-23c-4 7-7 8-11 7-4-2-10-2-14 0-4 1-7 0-11-7z" fill="#c9cbc8" />
        <path d="M42 62c4 2 8 2 12 0" stroke="#7d5a4c" strokeWidth="2" strokeLinecap="round" fill="none" />
        <g fill="none" stroke="#2a2f31" strokeWidth="1.8"><circle cx="39" cy="42" r="6.5" /><circle cx="57" cy="42" r="6.5" /><path d="M45.5 41c1.5-1 3.5-1 5 0" /></g>
        <circle cx="39" cy="42" r="2" fill="#22282b" /><circle cx="57" cy="42" r="2" fill="#22282b" />
        <path d="M32 33l11-1M53 32l11 1" stroke="#a5a8a5" strokeWidth="2.6" strokeLinecap="round" />
      </>}
      {id === 'teacher' && <>
        <rect width="96" height="96" fill="#66855f" />
        <path d="M21 44c-2-22 10-33 27-33s29 11 27 33c-1 14 3 22 5 28H16c2-6 6-14 5-28z" fill="#4d2f22" />
        <path d="M12 96c3-18 15-24 36-24s33 6 36 24z" fill="#d9b45b" /><path d="M40 62h16v12c-4 5-12 5-16 0z" fill="#8a5a3e" />
        <path d="M30 41c0-15 7-22 18-22s18 7 18 22c0 17-8 28-18 28S30 58 30 41z" fill="#a06b4b" />
        <path d="M28 42c-1-17 8-25 20-25s21 8 20 25c-5-4-9-9-11-15-7 7-18 9-26 9-1 2-2 4-3 6z" fill="#4d2f22" />
        <path d="M36 44c1.5-2.5 5-2.5 6.5 0M53.5 44c1.5-2.5 5-2.5 6.5 0" stroke="#2a1a14" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        <path d="M40 55c4 5 12 5 16 0" stroke="#5e2a22" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        <circle cx="35" cy="52" r="3" fill="#b5735a" /><circle cx="61" cy="52" r="3" fill="#b5735a" />
        <path d="M34 77c8 8 20 8 28 0" stroke="#b48d36" strokeWidth="3" fill="none" />
      </>}
    </svg>
  )
}
