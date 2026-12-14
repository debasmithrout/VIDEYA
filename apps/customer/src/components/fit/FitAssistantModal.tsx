import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  INSUFFICIENT_SIZING_MESSAGE,
  recommendSizeForProduct,
  resolveProductFitProfile,
  validateFitMeasurements,
} from '@/lib/fitRecommendation';
import { trackStorefrontEvent } from '@/lib/telemetry';
import type { GarmentSize, Product } from '@/types/catalog';
import type {
  FitPriority,
  FitQuestionnaireInput,
  FitRecommendationResult,
  FootwearFitPreference,
  MeasurementUnit,
  TopsFitPreference,
  TrousersFitPreference,
} from '@/types/sizing';

interface FitAssistantModalProps {
  open: boolean;
  onClose: () => void;
  product: Product;
  currentSelectedSize: GarmentSize;
  onApplyRecommendedSize: (size: GarmentSize, wasManualOverride: boolean) => void;
  onOpenSizeChart: () => void;
}

type StepKey = 'fit_pref' | 'usual_size' | 'measurements' | 'result';

function buildStepsForCategory(hasSufficientData: boolean): StepKey[] {
  if (!hasSufficientData) return ['result'];
  return ['fit_pref', 'usual_size', 'measurements', 'result'];
}

export function FitAssistantModal({
  open,
  onClose,
  product,
  currentSelectedSize,
  onApplyRecommendedSize,
  onOpenSizeChart,
}: FitAssistantModalProps) {
  const resolved = useMemo(() => resolveProductFitProfile(product), [product]);
  const steps = useMemo(
    () => buildStepsForCategory(resolved.hasSufficientData),
    [resolved.hasSufficientData]
  );

  const [stepIdx, setStepIdx] = useState(0);
  const [unit, setUnit] = useState<MeasurementUnit>(resolved.defaultUnit);
  const [fitPreference, setFitPreference] = useState<
    TopsFitPreference | TrousersFitPreference | FootwearFitPreference | undefined
  >(resolved.sizingCategory === 'footwear' ? 'comfortable' : 'regular');
  const [usualSize, setUsualSize] = useState<string>('');
  const [priority, setPriority] = useState<FitPriority>('balanced');
  const [preferredLength, setPreferredLength] = useState<'cropped' | 'standard' | 'tall'>('standard');

  // Text state avoids number-input quirks while keeping answers strictly ephemeral
  const [chestStr, setChestStr] = useState('');
  const [heightStr, setHeightStr] = useState('');
  const [waistStr, setWaistStr] = useState('');
  const [hipStr, setHipStr] = useState('');
  const [footStr, setFootStr] = useState('');
  const [manualResultSize, setManualResultSize] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Reset all questionnaire state cleanly when switching products
  useEffect(() => {
    setStepIdx(0);
    setUnit(resolved.defaultUnit);
    setFitPreference(resolved.sizingCategory === 'footwear' ? 'comfortable' : 'regular');
    setUsualSize('');
    setPriority('balanced');
    setPreferredLength('standard');
    setChestStr('');
    setHeightStr('');
    setWaistStr('');
    setHipStr('');
    setFootStr('');
    setManualResultSize(null);
    setFieldErrors({});
  }, [product.id, resolved.defaultUnit, resolved.sizingCategory]);

  useEffect(() => {
    if (!open) return;
    trackStorefrontEvent({
      name: 'fit_assistant_opened',
      payload: {
        productId: product.id,
        category: product.category,
        sizingCategory: resolved.sizingCategory,
      },
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, product.category, product.id, resolved.sizingCategory]);

  const parseOptionalNumber = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : NaN;
  };

  const questionnaireInput: FitQuestionnaireInput = useMemo(
    () => ({
      unit,
      fitPreference,
      usualSize: usualSize || undefined,
      priority,
      preferredLength,
      chest: parseOptionalNumber(chestStr),
      height: parseOptionalNumber(heightStr),
      waist: parseOptionalNumber(waistStr),
      hip: parseOptionalNumber(hipStr),
      footLength: parseOptionalNumber(footStr),
    }),
    [chestStr, fitPreference, footStr, heightStr, hipStr, preferredLength, priority, unit, usualSize, waistStr]
  );

  const activeStep = steps[Math.min(stepIdx, steps.length - 1)];

  const result: FitRecommendationResult | null = useMemo(() => {
    if (activeStep !== 'result') return null;
    return recommendSizeForProduct(product, questionnaireInput);
  }, [activeStep, product, questionnaireInput]);

  useEffect(() => {
    if (!open || activeStep !== 'result' || !result) return;
    trackStorefrontEvent({
      name: 'fit_questionnaire_completed',
      payload: {
        productId: product.id,
        sizingCategory: resolved.sizingCategory,
        status: result.status,
      },
    });
    if (result.status === 'recommended') {
      trackStorefrontEvent({
        name: 'fit_recommendation_generated',
        payload: {
          productId: product.id,
          recommendedSize: result.recommendedSize,
          confidence: result.confidence,
        },
      });
    }
  }, [activeStep, open, product.id, resolved.sizingCategory, result]);

  if (!open) return null;

  const handleRestart = () => {
    setStepIdx(0);
    setManualResultSize(null);
    setFieldErrors({});
  };

  const handleNextFromFitPref = () => {
    trackStorefrontEvent({
      name: 'fit_questionnaire_started',
      payload: {
        productId: product.id,
        sizingCategory: resolved.sizingCategory,
      },
    });
    setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
  };

  const handleNextFromUsualSize = () => {
    setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
  };

  const handleComputeRecommendation = () => {
    const errs = validateFitMeasurements(resolved.sizingCategory, questionnaireInput);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setManualResultSize(null);
    setStepIdx(steps.indexOf('result'));
  };

  const handleUnitSwitch = (nextUnit: MeasurementUnit) => {
    if (nextUnit === unit) return;
    setUnit(nextUnit);
    setFieldErrors({});
  };

  const finalSizeToApply =
    (manualResultSize ?? result?.recommendedSize ?? currentSelectedSize) as GarmentSize;

  const totalQuestionSteps = steps.filter((s) => s !== 'result').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fit-assistant-title"
    >
      <div
        className="fixed inset-0 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white border border-[var(--border-strong)] rounded-arch deck-elevation">
        {/* Top Bar */}
        <div className="sticky top-0 z-10 bg-[var(--color-deep-blue)] text-white px-5 py-4 flex items-center justify-between gap-4 border-b border-white/15">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
            <div className="min-w-0">
              <p className="eyebrow-label text-[var(--color-ice-blue)]">
                VIDEYA FIT ASSISTANT · FIND YOUR PERFECT FIT
              </p>
              <h2
                id="fit-assistant-title"
                className="font-editorial text-lg font-semibold uppercase truncate"
              >
                {product.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fit assistant"
            className="p-1.5 text-[var(--color-ice-blue)] hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress Indicator */}
        {totalQuestionSteps > 0 && activeStep !== 'result' && (
          <div className="px-5 pt-4 pb-1 space-y-2">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              <span>
                Step {stepIdx + 1} of {totalQuestionSteps}
              </span>
              <span>Your fit. Your confidence.</span>
            </div>
            <div className="h-1 bg-[var(--color-ice-blue)] overflow-hidden rounded-sharp">
              <div
                className="h-full bg-[var(--color-fuchsia)] transition-all duration-300"
                style={{ width: `${Math.round(((stepIdx + 1) / totalQuestionSteps) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 text-[var(--color-deep-blue)]">
          {/* STEP 1: Fit Preference */}
          {activeStep === 'fit_pref' && (
            <div className="space-y-4">
              <div>
                <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                  QUESTION 01 // DRAPE PREFERENCE
                </p>
                <h3 className="font-editorial text-xl font-bold uppercase mt-1">
                  {resolved.sizingCategory === 'footwear'
                    ? 'How do you prefer your footwear to feel?'
                    : resolved.sizingCategory === 'trousers'
                      ? 'How do you usually prefer trousers to fit?'
                      : 'How do you usually like your clothes to fit?'}
                </h3>
                {resolved.fitLabel && (
                  <p className="text-xs text-[var(--ink-secondary)] mt-1">
                    This silhouette is cut as: <strong>{resolved.fitLabel}</strong>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {resolved.sizingCategory === 'footwear' ? (
                  <>
                    {(
                      [
                        {
                          value: 'snug',
                          title: 'Snug / Contoured Fit',
                          desc: 'Minimal extra space ahead of the toes for a sharp tailored hold.',
                        },
                        {
                          value: 'comfortable',
                          title: 'Comfortable Everyday Fit',
                          desc: 'Standard toe-box clearance for all-day walking and midweight socks.',
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setFitPreference(opt.value)}
                        aria-pressed={fitPreference === opt.value}
                        className={`p-4 text-left border rounded-arch transition-colors cursor-pointer ${
                          fitPreference === opt.value
                            ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white'
                            : 'bg-[var(--color-ice-blue)]/35 border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)]'
                        }`}
                      >
                        <p className="font-mono text-xs font-bold uppercase tracking-[0.12em]">
                          {opt.title}
                        </p>
                        <p
                          className={`text-xs mt-1 ${
                            fitPreference === opt.value ? 'text-[var(--color-ice-blue)]' : 'text-[var(--ink-secondary)]'
                          }`}
                        >
                          {opt.desc}
                        </p>
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    {(
                      [
                        {
                          value: 'slim',
                          title: 'Slim / Close Fit',
                          desc: 'Follows body lines closely with minimal excess volume.',
                        },
                        {
                          value: 'regular',
                          title: 'Regular Fit',
                          desc: 'Balanced everyday proportion with natural ease.',
                        },
                        {
                          value: resolved.sizingCategory === 'trousers' ? 'relaxed' : 'oversized',
                          title:
                            resolved.sizingCategory === 'trousers'
                              ? 'Relaxed Fit'
                              : 'Relaxed / Oversized Fit',
                          desc: 'Generous drape through the silhouette for layering and comfort.',
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setFitPreference(opt.value)}
                        aria-pressed={fitPreference === opt.value}
                        className={`p-4 text-left border rounded-arch transition-colors cursor-pointer ${
                          fitPreference === opt.value
                            ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white'
                            : 'bg-[var(--color-ice-blue)]/35 border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)]'
                        }`}
                      >
                        <p className="font-mono text-xs font-bold uppercase tracking-[0.12em]">
                          {opt.title}
                        </p>
                        <p
                          className={`text-xs mt-1 ${
                            fitPreference === opt.value ? 'text-[var(--color-ice-blue)]' : 'text-[var(--ink-secondary)]'
                          }`}
                        >
                          {opt.desc}
                        </p>
                      </button>
                    ))}
                  </>
                )}
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onOpenSizeChart}
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5" /> Open Size Chart
                </button>
                <button
                  type="button"
                  onClick={handleNextFromFitPref}
                  className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  Continue <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Usual Size + Fit Priority / Length */}
          {activeStep === 'usual_size' && (
            <div className="space-y-5">
              <div>
                <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                  QUESTION 02 // BASELINE SIZE
                </p>
                <h3 className="font-editorial text-xl font-bold uppercase mt-1">
                  {resolved.sizingCategory === 'footwear'
                    ? 'Which UK/IN shoe size do you normally wear?'
                    : 'Which size do you normally wear in this category?'}
                </h3>
                <p className="text-xs text-[var(--ink-secondary)] mt-1">
                  Showing only sizes supported by this item. You can also skip and enter measurements next.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {product.available_sizes.map((sz) => {
                  const active = usualSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setUsualSize((prev) => (prev === sz ? '' : sz))}
                      aria-pressed={active}
                      className={`py-2.5 px-2 border font-mono text-xs uppercase rounded-arch transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-bold'
                          : 'bg-[var(--color-ice-blue)]/40 border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                      }`}
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>

              {resolved.sizingCategory === 'tops_outerwear' && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]">
                    What matters most to you?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { value: 'closer', label: 'A closer fit' },
                        { value: 'balanced', label: 'Balanced everyday' },
                        { value: 'room', label: 'Extra room & comfort' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setPriority(p.value)}
                        aria-pressed={priority === p.value}
                        className={`px-3 py-2.5 border font-mono text-[11px] uppercase rounded-arch cursor-pointer transition-colors ${
                          priority === p.value
                            ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-semibold'
                            : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {resolved.sizingCategory === 'trousers' && resolved.supportsInseam && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]">
                    Preferred trouser length
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { value: 'cropped', label: 'Cropped / Ankle' },
                        { value: 'standard', label: 'Standard Break' },
                        { value: 'tall', label: 'Full / Tall' },
                      ] as const
                    ).map((len) => (
                      <button
                        key={len.value}
                        type="button"
                        onClick={() => setPreferredLength(len.value)}
                        aria-pressed={preferredLength === len.value}
                        className={`px-3 py-2.5 border font-mono text-[11px] uppercase rounded-arch cursor-pointer transition-colors ${
                          preferredLength === len.value
                            ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-semibold'
                            : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                        }`}
                      >
                        {len.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStepIdx((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.12em] text-[var(--ink-secondary)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  onClick={handleNextFromUsualSize}
                  className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  Continue <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Optional Category-Specific Measurements */}
          {activeStep === 'measurements' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                    QUESTION 03 // OPTIONAL MEASUREMENTS
                  </p>
                  <h3 className="font-editorial text-xl font-bold uppercase mt-1">
                    Your Measurements
                  </h3>
                  <p className="text-xs text-[var(--ink-secondary)] mt-1">
                    Optional — kept strictly in temporary session memory and never stored or tracked.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Measurement input unit"
                  className="inline-flex border border-[var(--border-strong)] rounded-arch overflow-hidden shrink-0"
                >
                  {(['cm', 'in'] as MeasurementUnit[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => handleUnitSwitch(u)}
                      aria-pressed={unit === u}
                      className={`px-3 py-1.5 font-mono text-[11px] font-semibold uppercase cursor-pointer transition-colors ${
                        unit === u
                          ? 'bg-[var(--color-deep-blue)] text-white'
                          : 'bg-white text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/60'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              {resolved.sizingCategory === 'tops_outerwear' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1.5 block">
                    <span className="font-mono text-[11px] font-semibold uppercase">
                      Chest ({unit}) — Optional
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      value={chestStr}
                      onChange={(e) => setChestStr(e.target.value)}
                      placeholder={unit === 'cm' ? 'e.g. 99' : 'e.g. 39'}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch font-mono focus:outline-none focus:border-[var(--color-fuchsia)]"
                    />
                    {fieldErrors.chest && (
                      <p className="text-xs text-[var(--color-fuchsia)]">{fieldErrors.chest}</p>
                    )}
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="font-mono text-[11px] font-semibold uppercase">
                      Height ({unit}) — Optional
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      value={heightStr}
                      onChange={(e) => setHeightStr(e.target.value)}
                      placeholder={unit === 'cm' ? 'e.g. 178' : 'e.g. 70'}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch font-mono focus:outline-none focus:border-[var(--color-fuchsia)]"
                    />
                    {fieldErrors.height && (
                      <p className="text-xs text-[var(--color-fuchsia)]">{fieldErrors.height}</p>
                    )}
                  </label>
                </div>
              )}

              {resolved.sizingCategory === 'trousers' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1.5 block">
                    <span className="font-mono text-[11px] font-semibold uppercase">
                      Waist ({unit}) — Optional
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      value={waistStr}
                      onChange={(e) => setWaistStr(e.target.value)}
                      placeholder={unit === 'cm' ? 'e.g. 82' : 'e.g. 32'}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch font-mono focus:outline-none focus:border-[var(--color-fuchsia)]"
                    />
                    {fieldErrors.waist && (
                      <p className="text-xs text-[var(--color-fuchsia)]">{fieldErrors.waist}</p>
                    )}
                  </label>
                  {resolved.supportsHip && (
                    <label className="space-y-1.5 block">
                      <span className="font-mono text-[11px] font-semibold uppercase">
                        Hip ({unit}) — Optional
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        value={hipStr}
                        onChange={(e) => setHipStr(e.target.value)}
                        placeholder={unit === 'cm' ? 'e.g. 100' : 'e.g. 39.5'}
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch font-mono focus:outline-none focus:border-[var(--color-fuchsia)]"
                      />
                      {fieldErrors.hip && (
                        <p className="text-xs text-[var(--color-fuchsia)]">{fieldErrors.hip}</p>
                      )}
                    </label>
                  )}
                </div>
              )}

              {resolved.sizingCategory === 'footwear' && (
                <label className="space-y-1.5 block max-w-xs">
                  <span className="font-mono text-[11px] font-semibold uppercase">
                    Foot Length ({unit}) — Optional
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={footStr}
                    onChange={(e) => setFootStr(e.target.value)}
                    placeholder={unit === 'cm' ? 'e.g. 27.2' : 'e.g. 10.7'}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[var(--border-strong)] rounded-arch font-mono focus:outline-none focus:border-[var(--color-fuchsia)]"
                  />
                  {fieldErrors.footLength && (
                    <p className="text-xs text-[var(--color-fuchsia)]">{fieldErrors.footLength}</p>
                  )}
                </label>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStepIdx((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.12em] text-[var(--ink-secondary)] hover:text-[var(--color-deep-blue)] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
                <button
                  type="button"
                  onClick={handleComputeRecommendation}
                  className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  See My Recommended Size <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: Recommendation Result OR Insufficient Data */}
          {activeStep === 'result' && result && (
            <div className="space-y-5">
              {result.status === 'insufficient_data' ? (
                <div className="p-5 bg-[var(--color-ice-blue)]/45 border border-[var(--border-strong)] rounded-arch space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-5 h-5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                        INSUFFICIENT SIZING DATA
                      </p>
                      <p className="text-sm font-medium text-[var(--color-deep-blue)] leading-relaxed">
                        {result.explanation || INSUFFICIENT_SIZING_MESSAGE}
                      </p>
                      {result.insufficientDataReason && (
                        <p className="text-xs text-[var(--ink-secondary)]">
                          {result.insufficientDataReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 flex flex-wrap gap-2.5">
                    {resolved.hasSufficientData && (
                      <button
                        type="button"
                        onClick={handleRestart}
                        className="px-4 py-2 bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase tracking-[0.12em] rounded-arch cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Add Details &amp; Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSizeChart();
                      }}
                      className="px-4 py-2 border border-[var(--border-strong)] bg-white text-[var(--color-deep-blue)] font-mono text-xs uppercase tracking-[0.12em] rounded-arch cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Ruler className="w-3.5 h-3.5" /> View Size Chart
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-[var(--ink-secondary)] hover:text-[var(--color-deep-blue)] font-mono text-xs uppercase cursor-pointer"
                    >
                      Back to Product
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Result Banner */}
                  <div className="p-5 bg-[var(--color-deep-blue)] text-white rounded-arch space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="eyebrow-label text-[var(--color-ice-blue)] font-semibold">
                        YOUR RECOMMENDED SIZE
                      </span>
                      {result.confidence && (
                        <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                          {result.confidence}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight">
                        Recommended size: {manualResultSize ?? result.recommendedSize}
                      </span>
                      {manualResultSize && manualResultSize !== result.recommendedSize && (
                        <span className="font-mono text-[10px] uppercase text-[var(--color-ice-blue)]">
                          (Adjusted from {result.recommendedSize})
                        </span>
                      )}
                    </div>

                    <p className="text-xs sm:text-sm text-[var(--color-ice-blue)] leading-relaxed">
                      {result.explanation}
                    </p>

                    {result.fitPreferenceLabel && (
                      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/80">
                        Fit Preference Applied: {result.fitPreferenceLabel}
                        {result.alternativeSize ? ` · Alternative: ${result.alternativeSize}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Measurement Comparisons */}
                  {result.comparisons.length > 0 && (
                    <div className="space-y-2">
                      <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                        MEASUREMENT COMPARISON
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {result.comparisons.map((cmp) => (
                          <div
                            key={cmp.metricLabel}
                            className="p-3 bg-[var(--color-ice-blue)]/40 border border-[var(--border-subtle)] rounded-arch text-xs space-y-1"
                          >
                            <p className="font-mono text-[10px] font-bold uppercase text-[var(--color-fuchsia)]">
                              {cmp.metricLabel}
                            </p>
                            <p>
                              Yours: <strong>{cmp.customerValueDisplay}</strong>
                            </p>
                            <p className="text-[var(--ink-secondary)]">
                              Size spec: <strong>{cmp.chartRangeDisplay}</strong>
                            </p>
                            {cmp.note && (
                              <p className="text-[11px] text-[var(--ink-muted)]">{cmp.note}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Product Fit Note */}
                  {result.productFitNote && (
                    <div className="p-3.5 bg-white border border-[var(--border-subtle)] rounded-arch text-xs text-[var(--ink-secondary)]">
                      <strong className="font-mono uppercase text-[var(--color-deep-blue)]">
                        Garment Fit Note:
                      </strong>{' '}
                      {result.productFitNote}
                    </div>
                  )}

                  {/* Manual Adjustment */}
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      Adjust size manually (updates product selector)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {product.available_sizes.map((sz) => {
                        const active = (manualResultSize ?? result.recommendedSize) === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => {
                              setManualResultSize(sz);
                              if (sz !== result.recommendedSize) {
                                trackStorefrontEvent({
                                  name: 'fit_recommended_size_changed',
                                  payload: {
                                    productId: product.id,
                                    recommendedSize: result.recommendedSize,
                                    selectedSize: sz,
                                  },
                                });
                              }
                            }}
                            aria-pressed={active}
                            className={`px-3 py-1.5 font-mono text-xs uppercase border rounded-sharp cursor-pointer transition-colors ${
                              active
                                ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-bold'
                                : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                            }`}
                          >
                            {sz}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleRestart}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Restart
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSizeChart();
                        }}
                        className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                      >
                        <Ruler className="w-3.5 h-3.5" /> Full Size Chart
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onClose}
                        className="px-3.5 py-2 border border-[var(--border-strong)] font-mono text-[11px] uppercase rounded-arch cursor-pointer"
                      >
                        Back to Product
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const wasManual = Boolean(
                            manualResultSize && manualResultSize !== result.recommendedSize
                          );
                          trackStorefrontEvent({
                            name: 'fit_recommended_size_accepted',
                            payload: { productId: product.id, size: finalSizeToApply },
                          });
                          onApplyRecommendedSize(finalSizeToApply, wasManual);
                          onClose();
                        }}
                        className="px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-arch inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" /> Use Size {finalSizeToApply}
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Size guidance is calculated from garment specifications and your inputs; it does not add items to your bag automatically.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
