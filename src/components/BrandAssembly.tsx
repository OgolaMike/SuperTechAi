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
    <div className={`brand-assembly brand-assembly--${size}`} role="img" aria-label={holiday ? 'SuperTech Ai — Happy Holidays' : label}>
      <img
        className="brand-assembly__artwork"
        src={holiday ? '/supertechai-christmas.svg?v=20261225' : '/supertechai-logo.png?v=single-image-intro-20261209'}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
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
