import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import type { ReviewMediaItem } from '@/types/reviews';

interface ReviewImageLightboxProps {
  images: ReviewMediaItem[];
  initialIndex: number;
  productName: string;
  onClose: () => void;
}

export function ReviewImageLightbox({
  images,
  initialIndex,
  productName,
  onClose,
}: ReviewImageLightboxProps) {
  const [index, setIndex] = useState(
    Math.min(Math.max(initialIndex, 0), Math.max(0, images.length - 1))
  );
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && images.length > 1) {
        setIndex((i) => (i + 1) % images.length);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex((i) => (i - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length, onClose]);

  const current = images[index];
  if (!current) return null;

  const isFailed = Boolean(failedUrls[current.url]);

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#134371]/85 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Review image inspection for ${productName}`}
      data-testid="admin-review-lightbox"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#134371] rounded-arch max-w-2xl w-full overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3 bg-[#134371] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D8E2EB] block">
              Review Evidence Inspection • Image {index + 1} of {images.length}
            </span>
            <p className="text-xs font-semibold truncate">{current.alt || productName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image viewer"
            className="p-1.5 rounded-sharp border border-white/25 hover:bg-[#DB0D75] hover:border-[#DB0D75] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative bg-[#0B1726] flex items-center justify-center min-h-[320px] max-h-[68vh] p-4">
          {isFailed ? (
            <div
              data-testid="lightbox-image-unavailable"
              className="text-center text-[#D8E2EB] space-y-2 py-12 px-6"
            >
              <ImageOff className="w-8 h-8 mx-auto text-[#DB0D75]" />
              <p className="font-mono text-xs uppercase font-semibold">
                Image Unavailable or Access Restricted
              </p>
              <p className="text-[11px] text-[#D8E2EB]/80 max-w-sm">
                This image failed to load safely from backend storage. Private signed URLs and storage keys are not exposed in frontend clients.
              </p>
            </div>
          ) : (
            <img
              src={current.url}
              alt={current.alt || `${productName} submitted photo`}
              onError={() =>
                setFailedUrls((prev) => ({ ...prev, [current.url]: true }))
              }
              className="max-h-[60vh] max-w-full object-contain rounded-sharp"
            />
          )}

          {images.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous review image"
                onClick={() =>
                  setIndex((i) => (i - 1 + images.length) % images.length)
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-[#134371] hover:bg-[#DB0D75] hover:text-white shadow-md cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next review image"
                onClick={() => setIndex((i) => (i + 1) % images.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-[#134371] hover:bg-[#DB0D75] hover:text-white shadow-md cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono text-[var(--ink-secondary)]">
          <span>Type: {current.mimeType}</span>
          <span>ID: {current.id}</span>
        </div>
      </div>
    </div>
  );
}
