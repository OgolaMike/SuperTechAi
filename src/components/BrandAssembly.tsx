type Props = { size?: 'small' | 'large'; label?: string };

export function BrandAssembly({ size = 'small', label = 'SuperTech Ai' }: Props) {
  return (
    <div className={`brand-assembly brand-assembly--${size}`} role="img" aria-label={label}>
      <img
        className="brand-assembly__artwork"
        src="/supertechai-logo.png?v=restore-20261209"
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <span className="brand-assembly__layer brand-assembly__layer--ribbons" aria-hidden="true" />
      <span className="brand-assembly__layer brand-assembly__layer--candles" aria-hidden="true" />
      <span className="brand-assembly__layer brand-assembly__layer--coins" aria-hidden="true" />
      <span className="brand-assembly__layer brand-assembly__layer--lightning" aria-hidden="true" />
      <span className="brand-assembly__layer brand-assembly__layer--wordmark" aria-hidden="true" />
      <span className="brand-assembly__aura" aria-hidden="true" />
      <span className="brand-assembly__orbit brand-assembly__orbit--one" aria-hidden="true" />
      <span className="brand-assembly__orbit brand-assembly__orbit--two" aria-hidden="true" />
      <span className="brand-assembly__orbit brand-assembly__orbit--three" aria-hidden="true" />
      <span className="brand-assembly__spark brand-assembly__spark--one" aria-hidden="true" />
      <span className="brand-assembly__spark brand-assembly__spark--two" aria-hidden="true" />
      <span className="brand-assembly__spark brand-assembly__spark--three" aria-hidden="true" />
      <span className="brand-assembly__spark brand-assembly__spark--four" aria-hidden="true" />
      <span className="brand-assembly__core-flash" aria-hidden="true" />
    </div>
  );
}
