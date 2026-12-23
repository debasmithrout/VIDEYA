import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PermissionRequired } from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';

const sections = [
  ['Hero & Banners', 'Review a hero composition before opening the homepage editor.'],
  ['Deals & Offers', 'Plan Winter Sale and pedestal copy. Pricing and coupon rules are managed separately.'],
  ['Campaigns', 'Prepare seasonal imagery and copy. Scheduling and activation require the campaign service.'],
  ['Collections & Drops', 'Use the collection manager for visibility and release windows.'],
  ['Lookbook', 'Plan runway copy. Product assignment and curation are unavailable.'],
  ['Editorial Content', 'Prepare a short brand story for review.'],
  ['Gemini AI Studio', 'Use public campaign information only. Do not enter customer or confidential information.'],
  ['Preview & Publishing History', 'Review the current composition. History, scheduled publication and rollback are unavailable.'],
];
const formats = ['Hero headline', 'Campaign description', 'Product marketing', 'CTA suggestions',
  'Seasonal ideas', 'Collection description', 'Editorial', 'Banner composition', 'Desktop variant', 'Mobile variant'];

export function useDraftWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    const confirmExit = (e: MouseEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || !(e.target instanceof Element)) return;
      const link = e.target.closest('a[href]');
      if (link && !link.hasAttribute('target') && !window.confirm('Leave and discard unsaved edits?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', confirmExit, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', confirmExit, true);
    };
  }, [dirty]);
}

export function mediaIssue(type: string, bytes: number, width: number, height: number, portrait: boolean) {
  if (!['image/jpeg','image/png','image/webp','video/webm','video/mp4'].includes(type)) return 'Choose JPEG, PNG, WebP, WebM or MP4.';
  if (!bytes || bytes > 25 * 1024 * 1024) return 'Choose a non-empty file up to 25 MiB for this local preview.';
  if (!width || !height || Math.abs(width / height - (portrait ? 9 / 16 : 16 / 9)) > .15)
    return portrait ? 'Choose a portrait composition near 9:16.' : 'Choose a landscape composition near 16:9.';
  return '';
}

function MediaCheck({ portrait }: { portrait: boolean }) {
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [alt, setAlt] = useState('');
  useEffect(() => {
    if (!file) return;
    const issue = mediaIssue(file.type, file.size, portrait ? 9 : 16, portrait ? 16 : 9, portrait);
    if (issue) { setError(issue); return; }
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file, portrait]);
  const check = (w: number, h: number) => file && setError(mediaIssue(file.type, file.size, w, h, portrait));
  const broken = () => setError('Unsupported codec or damaged media.');
  return <div className="min-w-0 space-y-2">
    <label className="block">{portrait ? 'Mobile' : 'Desktop'} media · local check
      <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" className="block w-full py-2"
        onChange={e => { setError(''); setUrl(''); setFile(e.target.files?.[0]); }} />
    </label>
    {url && (file?.type.startsWith('video/') ?
      <video className="max-h-52" muted controls playsInline src={url} onError={broken}
        onLoadedMetadata={({ currentTarget: v }) => check(v.videoWidth, v.videoHeight)} /> :
      <img className="max-h-52" src={url} alt={alt} onError={broken}
        onLoad={({ currentTarget: img }) => check(img.naturalWidth, img.naturalHeight)} />)}
    {file && <label>Alternative text<input className={field} value={alt} onChange={e => setAlt(e.target.value)} required /></label>}
    <p role="status">{error || (file && !alt.trim() && 'Add a description of the approved media.')}</p>
  </div>;
}

const field = 'block mt-1 w-full rounded-lg border border-slate-400 bg-transparent p-3 text-sm';
const control = 'min-h-11 border rounded-lg px-3 py-2 text-sm aria-pressed:bg-blue-700 aria-pressed:text-white disabled:opacity-60';
const reasons = {
  quota: 'Project quota exhausted.', rate: 'Rate limited. Wait before retrying.',
  cost: 'Spending limit reached.', unavailable: 'Generation unavailable. Continue manually.',
};
type Brief = { prompt: string; format: string; context: string };
type Generate = (brief: Brief) => Promise<{ copy: string } | { error: keyof typeof reasons }>;

export function CreativeDraft({ generate }: { generate?: Generate }) {
  const [active, setActive] = useState(0);
  const [width, setWidth] = useState(390);
  const [heading, setHeading] = useState('');
  const [copy, setCopy] = useState('');
  const [cta, setCta] = useState('');
  const [destination, setDestination] = useState('');
  const [brief, setBrief] = useState({ prompt: '', format: formats[0], context: '' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  useDraftWarning(Boolean(heading || copy || cta || destination || brief.prompt || brief.context));
  const request = async () => {
    if (!generate || running.current || !brief.prompt.trim()) return;
    running.current = true;
    setPending(true);
    setError('');
    try {
      const result = await generate(brief);
      if ('error' in result) setError(reasons[result.error]);
      else if (result.copy.trim()) setCopy(result.copy);
      else setError('No draft returned.');
    } catch { setError(reasons.unavailable); }
    finally { running.current = false; setPending(false); }
  };
  return <>
    <div className="flex flex-wrap gap-2">
      {sections.map(([name], i) => <button key={name} className={control}
        aria-pressed={active === i} onClick={() => setActive(i)}>{name}</button>)}
    </div>
    <h2 className="font-semibold text-xl">{sections[active][0]}</h2>
    <p>{sections[active][1]}</p>
    <p className="border-l-4 border-blue-500 pl-3">One temporary composition shared across sections. Leaving discards it. No uploads or published changes.</p>
    {active === 6 && <fieldset disabled={pending} className="space-y-3 min-w-0">
      <label>Content type<select className={field} value={brief.format} onChange={e => setBrief({ ...brief, format: e.target.value })}>
        {formats.map(x => <option key={x}>{x}</option>)}</select></label>
      <label>Campaign context<input className={field} value={brief.context} onChange={e => setBrief({ ...brief, context: e.target.value })} /></label>
      <label>Prompt<textarea className={field} value={brief.prompt} onChange={e => setBrief({ ...brief, prompt: e.target.value })} /></label>
      <button className={control} disabled={!generate || !brief.prompt.trim()} onClick={request}>
        {pending ? 'Generating…' : error ? 'Retry' : 'Generate draft'}</button>
      <p role="status">{!generate ? reasons.unavailable : error}</p>
    </fieldset>}
    <div className="grid gap-4 lg:grid-cols-2">
      <label>Heading<input className={field} value={heading} onChange={e => setHeading(e.target.value)} /></label>
      <label>Editable copy<textarea className={field} value={copy} disabled={pending} onChange={e => setCopy(e.target.value)} /></label>
      <label>CTA label<input className={field} value={cta} onChange={e => setCta(e.target.value)} /></label>
      <label>Destination<select className={field} value={destination} onChange={e => setDestination(e.target.value)}>
        <option value="">Choose a storefront route</option>
        {['/','/collections/all','/collections/new-drops','/collections/deals'].map(x => <option key={x}>{x}</option>)}
      </select></label>
    </div>
    {Boolean(cta.trim()) !== Boolean(destination) && <p role="alert">Provide both a label and destination.</p>}
    <div className={active === 0 || active === 2 ? 'grid gap-4 lg:grid-cols-2' : 'hidden'}>
      <MediaCheck portrait={false} /><MediaCheck portrait />
    </div>
    <div className="flex flex-wrap gap-2">
      {['Mobile','Tablet','Desktop'].map((device,i) => {
        const value = [390,768,1280][i];
        return <button key={device} className={control} aria-pressed={width === value} onClick={() => setWidth(value)}>{device}</button>;
      })}
    </div>
    <article style={{ maxWidth: width }} className="bg-[#101820] text-white rounded-xl p-6 space-y-4 [overflow-wrap:anywhere]">
      <p className="font-mono text-xs text-blue-300">COPY PREVIEW · UP TO {width}px</p>
      <h3 className="text-3xl font-semibold">{heading || 'Your heading'}</h3>
      <p className="whitespace-pre-wrap">{copy}</p>
      {destination && cta.trim() && <p>{cta} → {destination}</p>}
    </article>
    <p>Human review required. Saving, approval, history and publishing need a connected editorial service.</p>
  </>;
}

function Studio() {
  const { hasPermission, session } = useAdminAuth();
  return <main className="p-4 md:p-8 space-y-5 text-sm min-w-0">
    <h1 className="text-3xl font-semibold">Customization</h1>
    <nav className="flex gap-4 flex-wrap underline">
      {hasPermission('collections:read') && <Link to="/collections">Collections &amp; Drops manager</Link>}
      {hasPermission('products:read') && <Link to="/products">Product library</Link>}
      {V1_ADMIN_SCOPE.enableHomepageCms && <Link to="/homepage-editor">Homepage editor</Link>}
    </nav>
    {hasPermission('homepage:write') ? <CreativeDraft key={session?.adminId} /> : <p>Editing unavailable for this role.</p>}
  </main>;
}

export function CustomizationPage() {
  return <PermissionRequired permission="homepage:read"><Studio /></PermissionRequired>;
}
