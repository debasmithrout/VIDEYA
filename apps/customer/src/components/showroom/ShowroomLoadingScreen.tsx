import { VideyaLogo } from '@/components/common/VideyaLogo';

interface ShowroomLoadingScreenProps {
  progress: number;
}

export function ShowroomLoadingScreen({ progress }: ShowroomLoadingScreenProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[var(--bg-navy)] text-[var(--ink-ivory)] transition-opacity duration-700 select-none"
    >
      <div className="flex flex-col items-center max-w-sm px-6 text-center space-y-6">
        <VideyaLogo variant="mark" surface="dark" className="w-12 h-12 animate-pulse" />

        <div className="space-y-1.5">
          <p className="eyebrow-label text-[var(--accent-blue)]">
            VIDEYA ATELIER // SPATIAL RETAIL
          </p>
          <h2 className="font-editorial text-xl sm:text-2xl font-bold tracking-tight text-white uppercase">
            The State of Being Ready
          </h2>
          <p className="text-xs text-[var(--ink-on-navy-muted)]">
            Calibrating showroom lighting, concrete reflections, and garment displays.
          </p>
        </div>

        {/* Minimal Electric Blue Progress Bar */}
        <div className="w-56 h-[2px] bg-white/10 rounded-full overflow-hidden">
          <div
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            className="h-full bg-[var(--accent-blue)] transition-all duration-300 ease-out shadow-[0_0_8px_#0047FF]"
          />
        </div>

        <span className="font-mono text-[10px] tracking-[0.2em] text-[var(--ink-on-navy-muted)]">
          {Math.round(progress)}% LOADED
        </span>
      </div>
    </div>
  );
}
