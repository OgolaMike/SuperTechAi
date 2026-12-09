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
    </div>
  );
}
