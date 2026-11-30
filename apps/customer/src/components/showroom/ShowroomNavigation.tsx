import React from 'react';
import { RotateCcw, Grid, Box, Compass } from 'lucide-react';
import type { ShowroomDisplayItem } from './types';

interface ShowroomNavigationProps {
  items: ShowroomDisplayItem[];
  selectedItem: ShowroomDisplayItem | null;
  onSelectStation: (item: ShowroomDisplayItem) => void;
  onResetCamera: () => void;
  is3DMode: boolean;
  onToggleMode: () => void;
}

export const ShowroomNavigation: React.FC<ShowroomNavigationProps> = ({
  items,
  selectedItem,
  onSelectStation,
  onResetCamera,
  is3DMode,
  onToggleMode,
}) => {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 md:p-6 select-none">
      {/* Top HUD Bar */}
      <div className="flex items-center justify-between gap-3">
        {/* Left: Zone & Status */}
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-[#050B1A]/80 px-3.5 py-1.5 backdrop-blur-md text-[11px] font-mono tracking-wider text-[#F8F7F4]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#0047FF] opacity-75"></span>
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#0047FF]"></span>
          </span>
          <span className="font-semibold text-white">ZONE 01</span>
          <span className="text-white/40">/</span>
          <span className="hidden sm:inline text-white/70">ATELIER ROTUNDA</span>
          <span className="text-white/30 hidden md:inline">• 3 STATIONS</span>
        </div>

        {/* Right: Camera Reset & 2D/3D Toggle */}
        <div className="pointer-events-auto flex items-center gap-2">
          {is3DMode && (
            <button
              type="button"
              onClick={onResetCamera}
              className="group flex items-center gap-1.5 rounded-full border border-white/10 bg-[#050B1A]/80 px-3.5 py-1.5 text-[11px] font-medium tracking-wider text-[#F8F7F4] backdrop-blur-md transition-all hover:border-[#0047FF]/60 hover:bg-[#07142F] hover:text-white active:scale-95"
              title="Reset camera viewpoint to center"
              aria-label="Reset camera viewpoint"
            >
              <RotateCcw className="h-3 w-3 text-[#0047FF] transition-transform group-hover:-rotate-90" />
              <span>RESET VIEW</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMode}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#050B1A]/80 px-3.5 py-1.5 text-[11px] font-medium tracking-wider text-[#F8F7F4] backdrop-blur-md transition-all hover:border-white/30 hover:bg-[#07142F] hover:text-white active:scale-95"
            title={is3DMode ? 'Switch to 2D Editorial Grid' : 'Enter 3D Interactive Showroom'}
            aria-label={is3DMode ? 'Switch to 2D Editorial Grid' : 'Enter 3D Interactive Showroom'}
          >
            {is3DMode ? (
              <>
                <Grid className="h-3 w-3 text-white/70" />
                <span>2D GRID</span>
              </>
            ) : (
              <>
                <Box className="h-3 w-3 text-[#0047FF]" />
                <span className="text-[#0047FF]">3D SHOWROOM</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bottom HUD Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Station Navigation Quick Selector */}
        {is3DMode && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/10 bg-[#050B1A]/85 p-1 backdrop-blur-md">
            {items.map((item, idx) => {
              const isSelected = selectedItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectStation(item)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium tracking-wider transition-all ${
                    isSelected
                      ? 'bg-[#0047FF] text-white shadow-lg shadow-[#0047FF]/25'
                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  aria-label={`View Station 0${idx + 1}: ${item.label}`}
                >
                  <span className="font-mono text-[9px] opacity-75">0{idx + 1}</span>
                  <span className="hidden sm:inline truncate max-w-[120px]">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Interaction Guide */}
        {is3DMode && (
          <div className="pointer-events-auto hidden sm:flex items-center gap-2 rounded-full border border-white/5 bg-[#050B1A]/60 px-4 py-1.5 backdrop-blur-sm text-[11px] font-mono text-white/50">
            <Compass className="h-3 w-3 text-[#0047FF]" />
            <span>DRAG TO ROTATE</span>
            <span>•</span>
            <span>SCROLL TO ZOOM</span>
            <span>•</span>
            <span className="text-[#F8F7F4]/80">CLICK GARMENT TO INSPECT</span>
          </div>
        )}
      </div>
    </div>
  );
};
