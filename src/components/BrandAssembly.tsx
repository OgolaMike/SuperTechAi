type Props = { size?: 'small' | 'large'; label?: string };

const HOLIDAY_START = new Date('2026-12-24T00:00:00+03:00').getTime();
const HOLIDAY_END = new Date('2026-12-31T00:00:00+03:00').getTime();

function isHolidayBrandingActive() {
  const now = Date.now();
  return now >= HOLIDAY_START && now < HOLIDAY_END;
}

export function BrandAssembly({ size = 'small', label = 'SuperTech Ai' }: Props) {
  const holiday = isHolidayBrandingActive();
  return (
    <div className={`brand-assembly brand-assembly--${size}`} role="img" aria-label={holiday ? 'SuperTech Ai — Happy Holidays' : label} style={{ position: 'relative' }}>
      <img
        className="brand-assembly__artwork"
        src="/supertechai-logo.png?v=single-image-intro-20261209"
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      {holiday && (
        <svg
          aria-hidden="true"
          viewBox="0 0 240 200"
          style={{ position: 'absolute', left: '13%', top: '1%', width: '44%', height: '40%', zIndex: 5, overflow: 'visible', pointerEvents: 'none', transform: 'rotate(-12deg)', transformOrigin: '50% 50%', filter: 'drop-shadow(0 3px 3px rgba(0,0,0,.55))' }}
        >
          <path d="M24 142 C54 88 92 38 160 10 C154 60 176 105 216 142 Z" fill="#c9182b" stroke="#7f1020" strokeWidth="5" strokeLinejoin="round" />
          <path d="M160 10 C177 0 199 10 207 28 C214 46 201 60 184 58 C166 55 155 36 160 10Z" fill="#fff" stroke="#e8e8e8" strokeWidth="4" />
          <path d="M18 137 C64 116 151 112 222 140 C238 147 240 166 226 177 C208 193 178 179 150 177 C105 173 60 190 29 176 C8 167 2 148 18 137Z" fill="#fff" stroke="#d7dce4" strokeWidth="5" />
          <path d="M30 147 C88 131 160 132 211 150" fill="none" stroke="#f5f7fb" strokeWidth="5" strokeLinecap="round" opacity=".8" />
        </svg>
      )}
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
