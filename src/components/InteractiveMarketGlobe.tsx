import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Clock3, Globe2, Moon, Sun, Sunrise, Sunset } from 'lucide-react';

type Session = { id: string; city: string; region: string; timezone: string; open: number; close: number; color: string; longitude: number; latitude: number };
const SESSIONS: Session[] = [
  { id: 'sydney', city: 'Sydney', region: 'Asia-Pacific', timezone: 'Australia/Sydney', open: 8, close: 17, color: '#38bdf8', longitude: 151.2, latitude: -33.9 },
  { id: 'tokyo', city: 'Tokyo', region: 'Asia-Pacific', timezone: 'Asia/Tokyo', open: 9, close: 18, color: '#c084fc', longitude: 139.7, latitude: 35.7 },
  { id: 'london', city: 'London', region: 'Europe', timezone: 'Europe/London', open: 8, close: 17, color: '#fbbf24', longitude: -0.1, latitude: 51.5 },
  { id: 'new-york', city: 'New York', region: 'North America', timezone: 'America/New_York', open: 8, close: 17, color: '#34d399', longitude: -74, latitude: 40.7 },
];
type ClockInfo = { hour: number; minute: number; weekday: number; date: string; time: string };
function getClock(timezone: string, now: Date): ClockInfo {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return { hour: Number(get('hour')), minute: Number(get('minute')), weekday: dayNames.indexOf(get('weekday')), date: get('day') + ' ' + get('month'), time: get('hour') + ':' + get('minute') };
}
function sessionStatus(session: Session, now: Date) {
  const clock = getClock(session.timezone, now);
  const minuteOfDay = clock.hour * 60 + clock.minute;
  const opens = session.open * 60;
  const closes = session.close * 60;
  const weekday = clock.weekday >= 1 && clock.weekday <= 5;
  const isOpen = weekday && minuteOfDay >= opens && minuteOfDay < closes;
  let minutesUntil = 0;
  if (isOpen) minutesUntil = closes - minuteOfDay;
  else {
    for (let dayOffset = 0; dayOffset <= 7; dayOffset += 1) {
      const weekday = (clock.weekday + dayOffset) % 7;
      if (weekday < 1 || weekday > 5) continue;
      if (dayOffset === 0 && minuteOfDay < opens) {
        minutesUntil = opens - minuteOfDay;
        break;
      }
      if (dayOffset > 0) {
        minutesUntil = dayOffset * 1440 + opens - minuteOfDay;
        break;
      }
    }
  }
  return { ...clock, isOpen, minutesUntil };
}
function formatDuration(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60), minutes = totalMinutes % 60;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}
function globePoint(longitude: number, latitude: number) {
  const x = 190 + longitude / 180 * 145;
  const y = 125 - latitude / 90 * 92;
  return { x, y };
}

export function InteractiveMarketGlobe() {
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState('london');
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const statuses = useMemo(() => SESSIONS.map((session) => ({ session, status: sessionStatus(session, now) })), [now]);
  const activeCount = statuses.filter((item) => item.status.isOpen).length;
  const selectedSession = statuses.find((item) => item.session.id === selected) ?? statuses[0];
  const utc = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

  return (
    <section className="mt-8 space-y-6" data-testid="interactive-market-globe">
      <header className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.15] via-surface/[0.04] to-sky-500/[0.08] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent"><Globe2 className="h-4 w-4" /> The world’s trading day · in one view</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">Interactive Market Globe</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">See the major financial centres move through their local trading hours, identify sessions that are open and understand when global activity overlaps. Times automatically follow each city’s daylight-saving rules.</p>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Sessions open now</p><p className="mt-1 text-3xl font-black tabular-nums text-up">{activeCount}<span className="text-sm text-ink-3"> / 4</span></p></div>
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">UTC reference</p><p className="mt-1 text-3xl font-black tabular-nums text-ink">{utc}</p></div>
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Clock refresh</p><p className="mt-1 flex items-center gap-2 text-lg font-black text-ink"><Clock3 className="h-5 w-5 text-accent" /> Every 30 seconds</p></div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)]">
        <section className="relative overflow-hidden rounded-3xl border border-line/15 bg-[#071326] p-3 sm:p-5">
          <div className="absolute inset-0 opacity-25" style={{ backgroundImage: 'radial-gradient(circle at 50% 45%, rgba(34,145,255,.35), transparent 55%), linear-gradient(rgba(90,150,220,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(90,150,220,.08) 1px, transparent 1px)', backgroundSize: 'auto, 28px 28px, 28px 28px' }} />
          <div className="relative mx-auto max-w-[620px]">
            <div className="mb-3 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-sky-200/70"><span>Global session map</span><span>UTC {utc}</span></div>
            <svg viewBox="0 0 380 250" role="img" aria-label="Stylised globe showing Sydney, Tokyo, London and New York trading sessions" className="w-full">
              <defs>
                <radialGradient id="market-globe-fill" cx="42%" cy="35%"><stop offset="0%" stopColor="#1d5c94" /><stop offset="72%" stopColor="#0b2949" /><stop offset="100%" stopColor="#06172c" /></radialGradient>
                <clipPath id="market-globe-clip"><circle cx="190" cy="125" r="112" /></clipPath>
              </defs>
              <circle cx="190" cy="125" r="118" fill="none" stroke="#60a5fa" strokeOpacity=".22" strokeWidth="1" />
              <circle cx="190" cy="125" r="112" fill="url(#market-globe-fill)" stroke="#60a5fa" strokeOpacity=".65" strokeWidth="1.5" />
              <g clipPath="url(#market-globe-clip)" fill="none" stroke="#7dd3fc" strokeOpacity=".24">
                <ellipse cx="190" cy="125" rx="48" ry="112" />
                <ellipse cx="190" cy="125" rx="88" ry="112" />
                <ellipse cx="190" cy="125" rx="112" ry="37" />
                <ellipse cx="190" cy="125" rx="112" ry="76" />
                <path d="M78 125 H302 M190 13 V237" strokeDasharray="3 5" />
                <path d="M92 66 Q190 25 288 66 M92 184 Q190 225 288 184" />
              </g>
              <g clipPath="url(#market-globe-clip)" fill="#8bc5df" fillOpacity=".26" stroke="#a5d8f3" strokeOpacity=".32">
                <path d="M104 72 l15 -17 21 4 10 13 -7 14 -19 2 -8 14 -15 -7 -7 -14z M141 102 l16 -8 13 10 -4 21 -12 15 -8 27 -11 14 -8 -23 7 -22 -6 -19z M174 49 l20 -9 17 7 8 18 -11 12 -18 -5 -13 8 -13 -12z M203 81 l29 -13 28 8 12 17 -11 14 -20 -4 -13 17 -21 -7 -12 -18z M232 145 l22 -7 19 12 7 20 -17 18 -18 -5 -12 -17z M263 54 l19 -7 17 13 -7 13 -23 0z" />
              </g>
              {SESSIONS.map((session) => {
                const point = globePoint(session.longitude, session.latitude);
                const status = statuses.find((item) => item.session.id === session.id)?.status;
                const active = Boolean(status?.isOpen);
                const isSelected = selected === session.id;
                return <g key={session.id} role="button" tabIndex={0} aria-label={`Select ${session.city} market session`} onClick={() => setSelected(session.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelected(session.id); }} className="cursor-pointer">
                  {active && <circle cx={point.x} cy={point.y} r="12" fill={session.color} fillOpacity=".12"><animate attributeName="r" values="8;15;8" dur="2.5s" repeatCount="indefinite" /></circle>}
                  <circle cx={point.x} cy={point.y} r={isSelected ? 6 : 4.5} fill={session.color} stroke="#fff" strokeOpacity=".8" strokeWidth="1.2" />
                  <text x={point.x + 9} y={point.y - 8} fill="#e0f2fe" fontSize="9" fontWeight="700">{session.city}</text>
                </g>;
              })}
            </svg>
            <div className="flex flex-wrap justify-center gap-3 pb-2 text-[10px] text-sky-100/80">{SESSIONS.map((session) => <span key={session.id} className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: session.color }} />{session.city}</span>)}</div>
          </div>
          <p className="relative text-center text-[10px] leading-relaxed text-sky-100/55">Illustrative session globe, not a geographic market-data feed. Local session clocks and weekday schedules are calculated from your device clock and IANA time-zone rules.</p>
        </section>

        <aside className="space-y-3">
          <div className="flex items-center justify-between gap-2"><h2 className="font-black text-ink">Major trading sessions</h2><span className="text-[10px] text-ink-3">Select a city</span></div>
          {statuses.map(({ session, status }) => <button key={session.id} type="button" onClick={() => setSelected(session.id)} aria-pressed={selected === session.id} className={`w-full rounded-2xl border p-4 text-left transition-colors ${selected === session.id ? 'border-accent/45 bg-accent/[0.07]' : 'border-line/15 bg-surface/[0.025] hover:border-accent/25'}`}>
            <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: session.color }} /><span className="text-sm font-black text-ink">{session.city}</span></div><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${status.isOpen ? 'bg-up/10 text-up' : 'bg-surface/10 text-ink-3'}`}>{status.isOpen ? 'OPEN' : 'CLOSED'}</span></div>
            <div className="mt-2 flex items-end justify-between gap-2"><div><p className="text-2xl font-black tabular-nums text-ink">{status.time}</p><p className="text-[10px] text-ink-3">{status.date} · {session.timezone}</p></div><div className="text-right"><p className="text-xs font-semibold text-ink-2">{String(session.open).padStart(2,'0')}:00–{String(session.close).padStart(2,'0')}:00</p><p className="mt-1 text-[10px] text-ink-3">{status.isOpen ? 'Closes in ' : 'Opens in '}{formatDuration(status.minutesUntil)}</p></div></div>
          </button>)}
        </aside>
      </div>

      <section className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="rounded-3xl border border-accent/20 bg-accent/[0.045] p-5">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Selected session</p>
          <h2 className="mt-2 text-2xl font-black text-ink">{selectedSession.session.city}</h2>
          <p className="mt-1 text-sm text-ink-2">{selectedSession.session.region} · {selectedSession.session.timezone}</p>
          <div className="mt-4 flex items-center gap-3">{selectedSession.status.isOpen ? <Sun className="h-6 w-6 text-up" /> : <Moon className="h-6 w-6 text-ink-3" />}<p className="text-sm font-semibold text-ink">{selectedSession.status.isOpen ? 'This session is currently open.' : 'This session is currently closed.'}</p></div>
          <p className="mt-2 text-xs text-ink-3">Scheduled local hours: {String(selectedSession.session.open).padStart(2,'0')}:00–{String(selectedSession.session.close).padStart(2,'0')}:00 on weekdays.</p>
        </div>
        <div className="rounded-3xl border border-line/15 bg-surface/[0.035] p-5">
          <div className="flex items-center gap-2"><Sunrise className="h-5 w-5 text-accent" /><h2 className="font-black text-ink">Session planning</h2></div>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">Use the session clocks to plan when to review markets. Open sessions do not guarantee higher liquidity, volatility or a trading opportunity in every instrument.</p>
          <div className="mt-4 flex flex-wrap gap-2"><span className="rounded-lg border border-line/15 px-3 py-2 text-xs text-ink-2"><Sunset className="mr-1 inline h-3.5 w-3.5" />London close 17:00 local</span><span className="rounded-lg border border-line/15 px-3 py-2 text-xs text-ink-2"><ArrowUpRight className="mr-1 inline h-3.5 w-3.5" />New York close 17:00 local</span></div>
        </div>
      </section>
      <p className="text-[10px] leading-relaxed text-ink-3">Session hours are simplified weekday reference windows, not exchange holiday calendars. FX market hours and individual exchange instruments can differ. Device time accuracy and time-zone database support affect the display.</p>
    </section>
  );
}
