import { useRevealOnScroll } from '@/lib/useRevealOnScroll';

export function RunwayPrelude() {
  const { ref, isVisible } = useRevealOnScroll<HTMLDivElement>();
  return (
    <div ref={ref} className="identity-frame" data-entered={isVisible}>
      <div className="identity-text">
        <p>
          <span>Dress with <strong>intent.</strong></span>
          <span>Move with <strong>confidence.</strong></span>
          <span>Be <strong>ready.</strong></span>
        </p>
      </div>
      <div className="identity-film" aria-hidden="true">
        <img src="/images/runway/look-05-cutout-512.webp" loading="lazy" alt="" />
        <img src="/images/runway/look-06-cutout-512.webp" loading="lazy" alt="" />
        <img src="/images/runway/look-03-cutout-512.webp" loading="lazy" alt="" />
      </div>
    </div>
  );
}

export function SignatureStrip() {
  return (
    <div className="signature-strip" aria-hidden="true">
      {Array.from({length: 8}, (_, i) => (
        <span key={i}>
          <img alt="" loading="lazy" src="/videya-mark-ivory.png" width="22" height="22" />
          VIDEYA · THE STATE OF BEING READY
        </span>
      ))}
    </div>
  );
}
