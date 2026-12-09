import type { CSSProperties } from 'react';

type Props = { size?: 'small' | 'large'; label?: string };

const pieces = [
  'brand-piece brand-piece--northwest',
  'brand-piece brand-piece--northeast',
  'brand-piece brand-piece--southwest',
  'brand-piece brand-piece--southeast',
  'brand-piece brand-piece--core',
];

export function BrandAssembly({ size = 'small', label = 'SuperTech Ai' }: Props) {
  return (
    <div className={`brand-assembly brand-assembly--${size}`} role="img" aria-label={label} style={{ '--brand-piece-count': pieces.length } as CSSProperties}>
      {pieces.map(piece => (
        <span className={piece} key={piece}>
          <img src="/supertechai-logo.png?v=32bbfde1" alt="" aria-hidden="true" />
        </span>
      ))}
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
