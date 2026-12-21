import { useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  ImageOff,
  Maximize2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ModalPortal } from '@/components/common/CommercePrimitives';
import { classifyReturnMediaUrl } from '@/components/returns/returnDisplayHelpers';

export function ReturnEvidenceViewer({
  evidenceUrls,
  returnNumber,
}: {
  evidenceUrls: string[];
  returnNumber: string;
}) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const imageUrls = evidenceUrls.filter((u) => classifyReturnMediaUrl(u) === 'image');

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight' && imageUrls.length > 1) {
        setLightboxIndex((i) => (i === null ? 0 : (i + 1) % imageUrls.length));
      }
      if (e.key === 'ArrowLeft' && imageUrls.length > 1) {
        setLightboxIndex((i) =>
          i === null ? 0 : (i - 1 + imageUrls.length) % imageUrls.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [imageUrls.length, lightboxIndex]);

  if (!evidenceUrls || evidenceUrls.length === 0) {
    return (
      <div
        data-testid="return-evidence-empty"
        className="p-4 rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] flex items-center gap-3 text-xs text-[#64748B]"
      >
        <Camera className="w-4 h-4 text-[#94A3B8] shrink-0" />
        <span>No customer photo or video evidence was attached to this return request.</span>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="return-evidence-viewer">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {evidenceUrls.map((url, idx) => {
          const kind = classifyReturnMediaUrl(url);
          const isFailed = Boolean(failedUrls[url]);

          if (kind === 'unsafe') {
            return (
              <div
                key={`${url}-${idx}`}
                className="p-3 rounded-[10px] border border-[#DC2626]/30 bg-[#FEF2F2] text-xs text-[#991B1B] flex items-center gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Unsupported evidence URL blocked safely.</span>
              </div>
            );
          }

          if (kind === 'video') {
            return (
              <div
                key={`${url}-${idx}`}
                className="rounded-[10px] border border-[#E2E8F0] bg-white overflow-hidden flex flex-col"
              >
                <div className="bg-[#0F172A] aspect-video flex items-center justify-center relative">
                  {isFailed ? (
                    <div className="p-4 text-center text-[#CBD5E1] space-y-1">
                      <Film className="w-6 h-6 mx-auto text-[#F87171]" />
                      <p className="text-[11px] font-medium">
                        Video evidence unavailable
                      </p>
                    </div>
                  ) : (
                    <video
                      src={url}
                      controls
                      preload="metadata"
                      playsInline
                      onError={() =>
                        setFailedUrls((prev) => ({ ...prev, [url]: true }))
                      }
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
                <div className="px-3 py-2 flex items-center justify-between text-[11px] text-[#64748B] bg-[#F8FAFC]">
                  <span className="inline-flex items-center gap-1 font-medium text-[#111827]">
                    <Film className="w-3.5 h-3.5 text-[#0A84FF]" />
                    Customer Video #{idx + 1}
                  </span>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0A84FF] hover:underline"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          }

          const imageIdx = imageUrls.indexOf(url);
          return (
            <div
              key={`${url}-${idx}`}
              className="rounded-[10px] border border-[#E2E8F0] bg-white overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => !isFailed && setLightboxIndex(Math.max(0, imageIdx))}
                disabled={isFailed}
                className="relative aspect-[4/3] bg-[#F1F5F9] overflow-hidden group cursor-pointer disabled:cursor-not-allowed"
              >
                {isFailed ? (
                  <div
                    data-testid="return-evidence-broken"
                    className="w-full h-full flex flex-col items-center justify-center p-3 text-center text-[#64748B] gap-1.5"
                  >
                    <ImageOff className="w-6 h-6 text-[#94A3B8]" />
                    <span className="text-[11px] font-medium">
                      Evidence image unavailable
                    </span>
                  </div>
                ) : (
                  <>
                    <img
                      src={url}
                      alt={`${returnNumber} customer evidence ${idx + 1}`}
                      loading="lazy"
                      onError={() =>
                        setFailedUrls((prev) => ({ ...prev, [url]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    <span className="absolute right-2 bottom-2 p-1.5 rounded-full bg-[#101820]/75 text-white opacity-90 group-hover:bg-[#0A84FF]">
                      <Maximize2 className="w-3 h-3" />
                    </span>
                  </>
                )}
              </button>
              <div className="px-3 py-2 flex items-center justify-between text-[11px] text-[#64748B] bg-[#F8FAFC]">
                <span className="inline-flex items-center gap-1 font-medium text-[#111827]">
                  <Camera className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Photo Evidence #{idx + 1}
                </span>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0A84FF] hover:underline"
                >
                  Source <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {lightboxIndex !== null && imageUrls[lightboxIndex] && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Evidence preview for ${returnNumber}`}
            onClick={() => setLightboxIndex(null)}
            className="fixed inset-0 z-[75] bg-[#101820]/85 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#E2E8F0] rounded-[12px] max-w-2xl w-full overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-3 bg-[#101820] text-white flex items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#94A3B8] block">
                    Return Evidence • Photo {lightboxIndex + 1} of {imageUrls.length}
                  </span>
                  <p className="text-xs font-semibold">{returnNumber}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Close evidence viewer"
                  className="p-1.5 rounded-[8px] border border-white/20 hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative bg-[#0B111A] min-h-[300px] max-h-[70vh] flex items-center justify-center p-4">
                <img
                  src={imageUrls[lightboxIndex]}
                  alt={`${returnNumber} zoomed evidence ${lightboxIndex + 1}`}
                  className="max-h-[62vh] max-w-full object-contain rounded-[6px]"
                />
                {imageUrls.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous evidence photo"
                      onClick={() =>
                        setLightboxIndex((i) =>
                          i === null ? 0 : (i - 1 + imageUrls.length) % imageUrls.length
                        )
                      }
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-[#111827] hover:bg-[#0A84FF] hover:text-white shadow cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next evidence photo"
                      onClick={() =>
                        setLightboxIndex((i) =>
                          i === null ? 0 : (i + 1) % imageUrls.length
                        )
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-[#111827] hover:bg-[#0A84FF] hover:text-white shadow cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
