import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import { ModalPortal } from '@/components/common/CommercePrimitives';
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
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] bg-[#101820]/80 backdrop-blur-xs flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`Review image inspection for ${productName}`}
        data-testid="admin-review-lightbox"
        onClick={onClose}
      >
        <div
          className="bg-white border border-[#E2E8F0] rounded-[12px] max-w-2xl w-full overflow-hidden shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-3.5 bg-[#101820] text-white flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#94A3B8] block">
                Review Evidence Inspection • Image {index + 1} of {images.length}
              </span>
              <p className="text-xs font-semibold truncate">{current.alt || productName}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close image viewer"
              className="p-1.5 rounded-[8px] border border-white/20 hover:bg-[#DC2626] hover:border-[#DC2626] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative bg-[#0B111A] flex items-center justify-center min-h-[320px] max-h-[68vh] p-4">
            {isFailed ? (
              <div
                data-testid="lightbox-image-unavailable"
                className="text-center text-[#CBD5E1] space-y-2 py-12 px-6"
              >
                <ImageOff className="w-8 h-8 mx-auto text-[#F87171]" />
                <p className="font-mono text-xs uppercase font-semibold">
                  Image Unavailable or Access Restricted
                </p>
                <p className="text-[11px] text-[#94A3B8] max-w-sm">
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
                className="max-h-[60vh] max-w-full object-contain rounded-[8px]"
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
                  className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/95 text-[#111827] hover:bg-[#0A84FF] hover:text-white shadow-md cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next review image"
                  onClick={() =>
                    setIndex((i) => (i + 1) % images.length)
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/95 text-[#111827] hover:bg-[#0A84FF] hover:text-white shadow-md cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-[11px] font-mono text-[#64748B]">
            <span>Type: {current.mimeType}</span>
            <span>ID: {current.id}</span>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
