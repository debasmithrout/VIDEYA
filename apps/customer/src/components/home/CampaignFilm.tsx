import { useEffect, useRef, useState } from 'react';

type Sources = { mp4: string; webm?: string } | { webm: string; mp4?: string };

// Only attach reviewed sources to a local slide. Published banners stay image-only.
export type CampaignFilmSources = { wide: Sources; portrait?: Sources };

export function CampaignFilm({ film, paused, poster }: {
  film: CampaignFilmSources;
  paused: boolean;
  poster: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!paused) setStarted(true);
  }, [paused]);

  useEffect(() => {
    const video = ref.current;
    if (!video || paused || failed) return;
    let current = true;
    video.muted = true;
    video.play().catch(() => { if (current) setFailed(true); });
    return () => {
      current = false;
      video.pause();
    };
  }, [started, paused, failed]);

  if (!started || failed) return null;
  return (
    <video ref={ref} muted playsInline loop preload="none" poster={poster}
      aria-hidden="true" tabIndex={-1}
      onPlaying={() => setReady(true)} onError={() => setFailed(true)}
      className="absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity"
      style={{ opacity: ready ? 1 : 0 }}>
      {film.portrait?.webm && <source media="(max-width: 639px)" src={film.portrait.webm} type="video/webm" />}
      {film.portrait?.mp4 && <source media="(max-width: 639px)" src={film.portrait.mp4} type="video/mp4" />}
      {film.wide.webm && <source src={film.wide.webm} type="video/webm" />}
      {film.wide.mp4 && <source src={film.wide.mp4} type="video/mp4" />}
    </video>
  );
}
