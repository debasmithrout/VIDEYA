import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { VideyaLogo } from './VideyaLogo';

export function BrandLoad({ label }: { label: string }) {
  return <div role="status" className="brand-load">
    <span className="mark-scan"><VideyaLogo variant="mark" /></span>{label}
  </div>;
}

export function ConfirmationMark() {
  return <svg className="order-check" width="38" height="38" viewBox="0 0 40 40" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="20" cy="20" r="18" strokeOpacity=".25" />
    <path d="m10 20 7 7 13-15" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

type NoticeKind = 'welcome' | 'standard';
const Announce = createContext<(text: string, kind?: NoticeKind) => void>(() => {});
export const useConfirmation = () => useContext(Announce);

export function Confirmations({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{text:string; kind:NoticeKind} | null>(null);
  const timer = useRef<number>();
  const announce = useCallback((text: string, kind:NoticeKind = 'standard') => {
    setNotice({text, kind});
    clearTimeout(timer.current);
    if (kind !== 'welcome') timer.current = window.setTimeout(() => setNotice(null), 3900);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <Announce.Provider value={announce}>
    {children}
    {notice?.kind === 'welcome' ? (
      <aside className="account-welcome ice-pane" aria-label="New account">
        <VideyaLogo variant="mark" />
        <div>
          <span className="eyebrow-label">VIDEYA / THE NEXT DIMENSION</span>
          <p role="status">{notice.text}</p>
          <Link to="/collections/all" onClick={() => setNotice(null)}>Explore collection →</Link>
        </div>
        <button type="button" aria-label="Dismiss welcome" onClick={() => setNotice(null)}>×</button>
      </aside>
    ) : notice && <div role="status" className="store-note" key={notice.text}>
      <ConfirmationMark />{notice.text}
    </div>}
  </Announce.Provider>;
}

export function registrationNotice(name: string, verificationRequired?: boolean) {
  return verificationRequired ? null : 'Account created. Welcome, ' + name.trim().split(/\s+/)[0] + '.';
}
