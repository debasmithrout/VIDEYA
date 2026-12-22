import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { VideyaLogo } from './VideyaLogo';

export function BrandLoad({ label }: { label: string }) {
  return <div role="status" className="brand-load">
    <VideyaLogo variant="mark" />{label}
  </div>;
}

export function ConfirmationMark() {
  return <svg className="order-check" width="38" height="38" viewBox="0 0 40 40" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="20" cy="20" r="18" strokeOpacity=".25" />
    <path d="m10 20 7 7 13-15" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

const Announce = createContext<(text: string) => void>(() => {});
export const useConfirmation = () => useContext(Announce);

export function Confirmations({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{text:string} | null>(null);
  const timer = useRef<number>();
  const announce = useCallback((text: string) => {
    setNotice({text});
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(null), 3900);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <Announce.Provider value={announce}>
    {children}
    {notice && <div role="status" className="store-note vd-glass-toast" key={notice.text}>
      <ConfirmationMark />{notice.text}
    </div>}
  </Announce.Provider>;
}

export function registrationNotice(name: string, verificationRequired?: boolean) {
  return verificationRequired ? null : 'Account created. Welcome, ' + name.trim().split(/\s+/)[0] + '.';
}
