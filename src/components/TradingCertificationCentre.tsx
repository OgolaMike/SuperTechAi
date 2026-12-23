import { useEffect, useMemo, useState } from 'react';
import { Award, BookCheck, CheckCircle2, CircleHelp, GraduationCap, Printer, RotateCcw, ShieldCheck, Trophy } from 'lucide-react';

type Question = { prompt: string; choices: string[]; answer: number; explanation: string };
type Module = { id: string; title: string; description: string; questions: Question[] };

const MODULES: Module[] = [
  { id: 'structure', title: 'Market structure', description: 'Recognise confirmed swing structure without anticipating unconfirmed pivots.', questions: [
    { prompt: 'When should a swing point be treated as confirmed in the documented SAR method?', choices: ['As soon as price turns intrabar', 'After the two-candle confirmation delay', 'Whenever an indicator changes colour'], answer: 1, explanation: 'The strategy waits for two candles to confirm a swing point. This avoids treating a provisional pivot as established structure.' },
    { prompt: 'Which structure supports a bullish market-structure reading?', choices: ['Lower highs and lower lows', 'Higher highs and higher lows', 'Equal highs only'], answer: 1, explanation: 'The documented bullish structure requires rising swing highs and rising swing lows.' },
  ] },
  { id: 'break-retest', title: 'Break & Retest', description: 'Separate a confirmed level break from a wick or an untested breakout.', questions: [
    { prompt: 'What is the first confirmation in a break-and-retest setup?', choices: ['A completed candle closes beyond the level', 'Price touches the level once', 'The trader predicts a breakout'], answer: 0, explanation: 'A completed candle close beyond the level is required before waiting for a retest.' },
    { prompt: 'If price never returns to retest the broken level, what is the disciplined action?', choices: ['Chase the move', 'Increase position size', 'Do not force an entry'], answer: 2, explanation: 'A missing retest means the planned setup has not completed. Chasing changes the strategy.' },
  ] },
  { id: 'risk', title: 'Risk discipline', description: 'Define invalidation and cash risk before considering a position.', questions: [
    { prompt: 'What should be decided before position size?', choices: ['A social-media opinion', 'The stop/invalidation point and cash risk', 'The desired profit only'], answer: 1, explanation: 'Position sizing depends on the distance to invalidation and the cash amount at risk.' },
    { prompt: 'A losing trade moves close to its stop. What is not a sound risk rule?', choices: ['Respect the planned stop', 'Reassess according to a pre-written rule', 'Widen the stop just to avoid closing'], answer: 2, explanation: 'Widening a stop to avoid accepting a loss increases risk beyond the original plan.' },
  ] },
  { id: 'confirmation', title: 'Signal confirmation', description: 'Understand completed candles, freshness and directional agreement.', questions: [
    { prompt: 'A wick pattern appears, but the required Unified Signal is stale. Is the setup authorised?', choices: ['Yes, the wick is enough', 'No, required confirmation is missing', 'Only if the candle is large'], answer: 1, explanation: 'The 3H Wick Intelligence rules require a fresh Unified Signal in the same direction.' },
    { prompt: 'Why use completed candles for a confirmation rule?', choices: ['To avoid relying on a signal that can disappear before close', 'To make every trade profitable', 'To guarantee a fill'], answer: 0, explanation: 'An unfinished candle can change shape and invalidate an apparent condition.' },
  ] },
  { id: 'review', title: 'Trade review', description: 'Record decisions and distinguish a valid process from a profitable outcome.', questions: [
    { prompt: 'A trade followed every rule but lost. What does that prove?', choices: ['The strategy is guaranteed to fail', 'The process can be valid even when an individual outcome loses', 'The stop should be removed'], answer: 1, explanation: 'A single outcome does not determine whether the decision followed the documented process. Review a meaningful sample.' },
    { prompt: 'Which journal entry is most useful for improvement?', choices: ['“Bad trade”', 'Only the final profit number', 'Setup evidence, entry reason, risk, exit and rule deviations'], answer: 2, explanation: 'A structured journal makes repeated decision patterns measurable and reviewable.' },
  ] },
];

const STORAGE_KEY = 'supertech-trading-certification-v1';
type ModuleResult = { score: number; passed: boolean; completedAt: string };
type Saved = { results: Record<string, ModuleResult>; bestScore: number };
const PASS_MARK = 80;

function loadProgress(): Saved {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Saved>;
    return { results: parsed.results && typeof parsed.results === 'object' ? parsed.results : {}, bestScore: Number(parsed.bestScore) || 0 };
  } catch { return { results: {}, bestScore: 0 }; }
}

export function TradingCertificationCentre() {
  const [saved, setSaved] = useState<Saved>(loadProgress);
  const [activeId, setActiveId] = useState(MODULES[0].id);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const active = MODULES.find((item) => item.id === activeId) ?? MODULES[0];
  const result = saved.results[activeId];
  const score = useMemo(() => active.questions.length ? Math.round(active.questions.reduce((total, question, index) => total + (answers[index] === question.answer ? 1 : 0), 0) / active.questions.length * 100) : 0, [active, answers]);
  const passedCount = MODULES.filter((item) => saved.results[item.id]?.passed).length;
  const certified = passedCount === MODULES.length;

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* Local progress remains best effort. */ }
  }, [saved]);

  const selectModule = (id: string) => { setActiveId(id); setAnswers({}); setSubmitted(false); };
  const submit = () => {
    setSubmitted(true);
    if (score >= PASS_MARK) {
      setSaved((current) => ({
        ...current,
        bestScore: Math.max(current.bestScore, score),
        results: { ...current.results, [activeId]: { score, passed: true, completedAt: new Date().toISOString() } },
      }));
    } else {
      setSaved((current) => ({
        ...current,
        results: { ...current.results, [activeId]: { score, passed: false, completedAt: new Date().toISOString() } },
      }));
    }
  };
  const reset = () => { setAnswers({}); setSubmitted(false); };
  const printCertificate = () => window.print();

  return (
    <section className="mt-8 space-y-6" data-testid="trading-certification-centre">
      <style>{`@media print { body * { visibility: hidden !important; } [data-certificate-print], [data-certificate-print] * { visibility: visible !important; } [data-certificate-print] { position: absolute; inset: 0; width: 100%; color: #111 !important; background: white !important; } .no-print { display: none !important; } }`}</style>
      <header className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.15] via-surface/[0.04] to-sky-500/[0.07] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent"><GraduationCap className="h-4 w-4" /> Demonstrate your trading knowledge</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">Trading Certification Centre</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">Learn, test and demonstrate your understanding of the documented SuperTech trading process. Pass each short assessment to unlock your personal completion certificate.</p>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Modules passed</p><p className="mt-1 text-3xl font-black tabular-nums text-accent">{passedCount}<span className="text-sm text-ink-3"> / {MODULES.length}</span></p></div>
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Pass requirement</p><p className="mt-1 text-3xl font-black tabular-nums text-ink">{PASS_MARK}%</p></div>
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Highest assessment</p><p className="mt-1 text-3xl font-black tabular-nums text-ink">{saved.bestScore}%</p></div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(260px,0.72fr)_minmax(0,1.5fr)]">
        <aside className="space-y-3">
          <h2 className="font-black text-ink">Learning pathway</h2>
          {MODULES.map((item, index) => {
            const passed = saved.results[item.id]?.passed;
            return <button key={item.id} type="button" onClick={() => selectModule(item.id)} aria-pressed={activeId === item.id} className={`w-full rounded-2xl border p-4 text-left transition-colors ${activeId === item.id ? 'border-accent/45 bg-accent/[0.08]' : 'border-line/15 bg-surface/[0.025] hover:border-accent/25'}`}>
              <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-bold uppercase tracking-wider text-accent">Module {String(index + 1).padStart(2, '0')}</span>{passed ? <CheckCircle2 className="h-4 w-4 text-up" /> : <span className="text-[10px] text-ink-3">{saved.results[item.id] ? 'Retry needed' : 'Not attempted'}</span>}</div>
              <p className="mt-2 text-sm font-black text-ink">{item.title}</p><p className="mt-1 text-xs leading-relaxed text-ink-3">{item.description}</p>
            </button>;
          })}
        </aside>

        <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Knowledge assessment</p><h2 className="mt-1 text-2xl font-black text-ink">{active.title}</h2><p className="mt-1 text-sm text-ink-3">{active.description}</p></div>
            {result?.passed && <span className="rounded-full border border-up/25 bg-up/[0.07] px-3 py-1.5 text-xs font-bold text-up">Passed · {result.score}%</span>}
          </div>
          <div className="mt-5 space-y-4">
            {active.questions.map((question, index) => <fieldset key={question.prompt} className="rounded-2xl border border-line/10 bg-canvas/20 p-4">
              <legend className="px-1 text-sm font-bold text-ink">{index + 1}. {question.prompt}</legend>
              <div className="mt-2 space-y-2">
                {question.choices.map((choice, choiceIndex) => {
                  const chosen = answers[index] === choiceIndex;
                  const correct = submitted && choiceIndex === question.answer;
                  const wrong = submitted && chosen && !correct;
                  return <label key={choice} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs leading-relaxed transition-colors ${correct ? 'border-up/35 bg-up/[0.06]' : wrong ? 'border-down/35 bg-down/[0.06]' : chosen ? 'border-accent/35 bg-accent/[0.06]' : 'border-line/10 bg-surface/[0.025]'}`}>
                    <input type="radio" name={`question-${index}`} checked={chosen} disabled={submitted} onChange={() => setAnswers((current) => ({ ...current, [index]: choiceIndex }))} className="mt-0.5 h-4 w-4 accent-sky-500" />
                    <span className="flex-1 text-ink-2">{choice}</span>
                  </label>;
                })}
              </div>
              {submitted && <p className="mt-3 flex gap-2 text-xs leading-relaxed text-ink-2"><CircleHelp className="h-4 w-4 shrink-0 text-accent" />{question.explanation}</p>}
            </fieldset>)}
          </div>
          {!submitted ? <button type="button" disabled={Object.keys(answers).length !== active.questions.length} onClick={submit} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-black text-slate-950 disabled:opacity-40"><BookCheck className="h-4 w-4" /> Submit assessment</button> : <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/15 bg-canvas/25 p-4"><div><p className="text-xs font-bold uppercase tracking-wider text-ink-3">Your result</p><p className={`mt-1 text-2xl font-black tabular-nums ${score >= PASS_MARK ? 'text-up' : 'text-down'}`}>{score}%</p><p className="text-xs text-ink-3">{score >= PASS_MARK ? 'Module passed.' : `You need ${PASS_MARK}% to pass. Review the explanations and try again.`}</p></div><button type="button" onClick={reset} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line/20 px-4 text-xs font-bold text-ink-2"><RotateCcw className="h-4 w-4" /> Try again</button></div>}
        </section>
      </div>

      {certified ? <section data-certificate-print className="rounded-3xl border-2 border-accent/40 bg-gradient-to-br from-accent/[0.08] to-surface p-6 text-center sm:p-10">
        <Award className="mx-auto h-12 w-12 text-accent" /><p className="mt-4 text-xs font-bold uppercase tracking-[0.25em] text-accent">SuperTech AI · Learning achievement</p><h2 className="mt-3 text-3xl font-black text-ink">Trading Foundations Certificate</h2><p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-2">This recognises completion of all five SuperTech AI trading knowledge assessments with a score of at least {PASS_MARK}% in each module.</p><p className="mt-5 text-lg font-semibold text-ink">Awarded to: SuperTech AI learner</p><p className="mt-2 text-xs text-ink-3">Completed {new Date().toLocaleDateString()} · Highest assessment score {saved.bestScore}%</p><p className="mt-5 text-[10px] leading-relaxed text-ink-3">Personal learning record only. This is not an accredited professional qualification, broker certification, proof of trading performance or independently verified identity credential.</p><button type="button" onClick={printCertificate} className="no-print mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-black text-slate-950"><Printer className="h-4 w-4" /> Print certificate</button>
      </section> : <div className="rounded-2xl border border-line/15 bg-surface/[0.03] p-4 text-xs leading-relaxed text-ink-3"><Trophy className="mb-2 h-5 w-5 text-accent" />Pass all five modules at {PASS_MARK}% or higher to unlock the printable Trading Foundations Certificate. Your progress is stored locally on this device; it is not yet an account-synced or independently verifiable credential.</div>}
      <p className="flex items-start gap-2 rounded-2xl border border-warn/25 bg-warn/[0.06] p-4 text-xs leading-relaxed text-ink-2"><ShieldCheck className="h-4 w-4 shrink-0 text-warn" />Education and assessment only. Passing these quizzes does not guarantee profitable trading or certify professional competence. The certificate is a personal completion record, not a regulated qualification.</p>
    </section>
  );
}

export default TradingCertificationCentre;
