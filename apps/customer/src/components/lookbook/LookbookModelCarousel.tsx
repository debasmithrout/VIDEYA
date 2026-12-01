import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import type { LookbookOutfit } from './types';

interface LookbookModelCarouselProps {
  outfits: LookbookOutfit[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  className?: string;
}

export const LookbookModelCarousel: React.FC<LookbookModelCarouselProps> = ({
  outfits,
  activeIndex,
  onSelectIndex,
  className = '',
}) => {
  const [showAltImage, setShowAltImage] = useState(false);
  const activeOutfit = outfits[activeIndex] || outfits[0];
  const total = outfits.length;

  const handlePrev = () => {
    setShowAltImage(false);
    onSelectIndex((activeIndex - 1 + total) % total);
  };

  const handleNext = () => {
    setShowAltImage(false);
    onSelectIndex((activeIndex + 1) % total);
  };

  const currentImage =
    showAltImage && activeOutfit.altModelImage
      ? activeOutfit.altModelImage
      : activeOutfit.modelImage;

  return (
    <div
      aria-label="Editorial Lookbook Lineup Stage"
      className={`relative w-full flex flex-col justify-between select-none ${className}`}
    >
      {/* Top Editorial Sub-Bar */}
      <div className="flex items-center justify-between pb-3 border-b border-[#EBE8E1] mb-4">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 bg-[#171717] text-white font-mono text-[9px] tracking-[0.16em] uppercase rounded-sharp font-semibold">
            {activeOutfit.badge || 'ATELIER LOOK'}
          </span>
          <span className="font-mono text-[10px] tracking-[0.14em] text-[#6B7280] uppercase">
            {activeOutfit.seasonTag}
          </span>
        </div>

        {/* View Toggle (Front vs Editorial Detail) */}
        {activeOutfit.altModelImage && (
          <button
            type="button"
            onClick={() => setShowAltImage((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-[#F3F4F6] border border-[#D1D5DB] text-[10px] font-mono uppercase tracking-[0.12em] text-[#171717] rounded-sharp transition-colors cursor-pointer"
          >
            <Eye className="w-3 h-3 text-[var(--accent-blue)]" />
            {showAltImage ? 'SHOW FULL OUTFIT' : 'EDITORIAL DETAIL'}
          </button>
        )}
      </div>

      {/* Main Model Presentation Stage */}
      <div className="relative w-full h-[580px] sm:h-[660px] lg:h-[720px] bg-[#FAF9F6] border border-[#EBE8E1] rounded-arch overflow-hidden flex items-center justify-center">
        {/* Subtle Architectural Studio Backdrop */}
        <div className="absolute inset-0 bg-radial from-white via-[#F8F7F4] to-[#EDE9DF] opacity-80 pointer-events-none" />

        {/* Large Central Active Model Image */}
        <div className="relative z-10 w-full h-full flex items-center justify-center p-2 sm:p-4">
          <img
            src={currentImage}
            alt={`${activeOutfit.title} — ${activeOutfit.lookCode}`}
            className="max-h-full max-w-full object-contain filter drop-shadow-md transition-all duration-500 ease-out"
            loading="eager"
            decoding="async"
          />
        </div>

        {/* Floating Left Preview of Previous Model */}
        <div
          onClick={handlePrev}
          className="hidden md:flex absolute left-2 lg:left-4 inset-y-12 w-20 lg:w-28 opacity-35 hover:opacity-75 transition-opacity duration-300 cursor-pointer z-20 items-center justify-center overflow-hidden"
          title="Click to view previous look"
        >
          <img
            src={outfits[(activeIndex - 1 + total) % total].modelImage}
            alt="Previous look preview"
            className="h-full w-full object-cover filter blur-[0.5px] scale-90 rounded-sharp"
          />
        </div>

        {/* Floating Right Preview of Next Model */}
        <div
          onClick={handleNext}
          className="hidden md:flex absolute right-2 lg:right-4 inset-y-12 w-20 lg:w-28 opacity-35 hover:opacity-75 transition-opacity duration-300 cursor-pointer z-20 items-center justify-center overflow-hidden"
          title="Click to view next look"
        >
          <img
            src={outfits[(activeIndex + 1) % total].modelImage}
            alt="Next look preview"
            className="h-full w-full object-cover filter blur-[0.5px] scale-90 rounded-sharp"
          />
        </div>

        {/* Navigation Arrows */}
        <button
          type="button"
          onClick={handlePrev}
          aria-label="View previous look"
          className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-30 w-10 h-10 bg-white/90 hover:bg-white border border-[#D1D5DB] hover:border-[#171717] rounded-full flex items-center justify-center text-[#171717] shadow-md transition-all cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleNext}
          aria-label="View next look"
          className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-30 w-10 h-10 bg-white/90 hover:bg-white border border-[#D1D5DB] hover:border-[#171717] rounded-full flex items-center justify-center text-[#171717] shadow-md transition-all cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Floating Bottom Look Badge */}
        <div className="absolute bottom-4 left-4 z-20 bg-white/95 backdrop-blur-xs border border-[#E5E7EB] px-3.5 py-2 rounded-sharp shadow-xs">
          <p className="font-mono text-[10px] text-[var(--accent-blue)] tracking-[0.16em] uppercase font-semibold">
            {activeOutfit.lookCode} OF 0{total}
          </p>
          <h4 className="font-editorial text-sm sm:text-base font-bold text-[#171717]">
            {activeOutfit.title}
          </h4>
        </div>
      </div>

      {/* Bottom Editorial Caption & Look Selector Dots */}
      <div className="mt-4 pt-3 border-t border-[#EBE8E1] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <p className="text-xs text-[#525252] max-w-xl leading-relaxed">
          {activeOutfit.editorialDescription}
        </p>

        {/* Thumbnail Selector Dots / Pills */}
        <div className="flex items-center gap-2 shrink-0">
          {outfits.map((outfit, idx) => (
            <button
              key={outfit.id}
              type="button"
              onClick={() => {
                setShowAltImage(false);
                onSelectIndex(idx);
              }}
              aria-label={`Jump to ${outfit.lookCode}: ${outfit.title}`}
              aria-pressed={idx === activeIndex}
              className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-sharp font-mono text-[10px] tracking-[0.14em] uppercase transition-all ${
                idx === activeIndex
                  ? 'bg-[#171717] text-white font-semibold shadow-xs'
                  : 'bg-white border border-[#E5E7EB] text-[#6B7280] hover:border-[#171717] hover:text-[#171717]'
              }`}
            >
              <span>{outfit.lookCode}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
