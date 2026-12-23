import { useEffect, useRef, useState } from 'react';

type Sources = { mp4: string; webm?: string } | { webm: string; mp4?: string };

// Only attach reviewed sources to a local slide. Published banners stay image-only.
export type CampaignFilmSources = { wide: Sources; portrait?: Sources };

function useIsPortraitHero(): boolean {
  const [portrait, setPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 760px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 760px)');
    const sync = () => setPortrait(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  return portrait;
}

export type FilmSourceDescriptor = { src: string; type: 'video/webm' | 'video/mp4' };

export function resolveHeroFilmSources(
  film: CampaignFilmSources,
  isPortraitViewport: boolean
): Sources {
  return isPortraitViewport && film.portrait ? film.portrait : film.wide;
}

export function buildCampaignSourceList(sources: Sources): FilmSourceDescriptor[] {
  const list: FilmSourceDescriptor[] = [];
  if (sources.webm) list.push({ src: sources.webm, type: 'video/webm' });
  if (sources.mp4) list.push({ src: sources.mp4, type: 'video/mp4' });
  return list;
}

export function CampaignFilm({ film, paused, poster }: {
  film: CampaignFilmSources;
  paused: boolean;
  poster: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const isPortrait = useIsPortraitHero();

  const activeSources = resolveHeroFilmSources(film, isPortrait);
  const sourceList = buildCampaignSourceList(activeSources);
  const sourceKey = sourceList.map((s) => s.src).join('|');

  useEffect(() => {
    setReady(false);
    setFailed(false);
  }, [sourceKey]);

  useEffect(() => {
    if (!paused) setStarted(true);
  }, [paused]);

  useEffect(() => {
    const video = ref.current;
    if (!video || paused || failed || sourceList.length === 0) return;
    let current = true;
    video.muted = true;
    video.play().catch((err) => {
      if (current && err?.name !== 'AbortError') setFailed(true);
    });
    return () => {
      current = false;
      video.pause();
    };
  }, [started, paused, failed, sourceKey, sourceList.length]);

  if (!started || failed || sourceList.length === 0) return null;
  return (
    <video
      key={sourceKey}
      ref={ref}
      muted
      playsInline
      loop
      preload="none"
      poster={poster}
      aria-hidden="true"
      tabIndex={-1}
      onPlaying={() => setReady(true)}
      onError={(e) => {
        if (e.target === e.currentTarget) setFailed(true);
      }}
      className="absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity"
      style={{ opacity: ready ? 1 : 0 }}
    >
      {sourceList.map((src, idx) => (
        <source
          key={src.src}
          src={src.src}
          type={src.type}
          onError={idx === sourceList.length - 1 ? () => setFailed(true) : undefined}
        />
      ))}
    </video>
  );
}
