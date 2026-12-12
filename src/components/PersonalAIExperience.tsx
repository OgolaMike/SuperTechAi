import { useEffect, useMemo, useState } from 'react';
import { BrainCircuit, Sparkles, ShieldAlert, BookOpen, MessageCircle, Send, Compass, Target, Volume2, VolumeX } from 'lucide-react';
import { askIndependentPersonalAI, getIndependentPersonalAIStatus } from '@/lib/independentApi';

type PersonalAISource = { title: string; url: string };
type PersonalAIMessage = { role: 'assistant' | 'member'; text: string; sources?: PersonalAISource[] };
type SignalContextItem = { symbol: string; timeframe: string; direction: 'BUY' | 'SELL'; signalEpoch: number; status: string; entry: number; stopLoss: number; tp1: number; tp2: number; tp3: number };
type Props = { signalsCount?: number; monitoredAssets?: string[]; signalContext?: SignalContextItem[] };

const starters = [
  { icon: Compass, title: 'What should I focus on?', prompt: 'What should I focus on today?' },
  { icon: ShieldAlert, title: 'Help me stay disciplined', prompt: 'Help me avoid emotional trading.' },
  { icon: BookOpen, title: 'Explain a signal simply', prompt: 'How do I read a signal without rushing?' },
  { icon: Target, title: 'Help me reflect', prompt: 'Help me review my trading habits and choose one improvement.' },
];

export function PersonalAIExperience({ signalsCount = 0, monitoredAssets = [], signalContext = [] }: Props) {
  const [goal, setGoal] = useState(() => localStorage.getItem('supertech-ai-member-goal') ?? 'Build consistent trading habits and protect my capital');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileMessage, setProfileMessage] = useState('');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<PersonalAIMessage[]>([]);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [serviceStatus, setServiceStatus] = useState<'unchecked' | 'checking' | 'connected' | 'configured' | 'unavailable'>('unchecked');
  const [autoSpeak, setAutoSpeak] = useState(() => localStorage.getItem('supertech-ai-companion-auto-speak') !== 'false');
  const [speechRate, setSpeechRate] = useState(1);
  const [speechVoice, setSpeechVoice] = useState('');
  const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recent = useMemo(() => monitoredAssets.slice(0, 6), [monitoredAssets]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    setSpeechSupported(true);
    const loadVoices = () => setSpeechVoices(window.speechSynthesis.getVoices());
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    const handleEnd = () => setSpeaking(false);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
      setSpeaking(false);
    };
  }, []);

  useEffect(() => {
    if (!speechVoice && speechVoices.length) {
      const preferred = speechVoices.find((voice) => /^en[-_](KE|GB|US)/i.test(voice.lang)) || speechVoices.find((voice) => voice.lang.toLowerCase().startsWith('en'));
      if (preferred) setSpeechVoice(preferred.voiceURI);
    }
  }, [speechVoices, speechVoice]);

  const speak = (text: string) => {
    if (!speechSupported || !text.trim()) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = speechVoices.find((item) => item.voiceURI === speechVoice);
    if (voice) utterance.voice = voice;
    utterance.rate = speechRate;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if (speechSupported) window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  useEffect(() => {
    const savedGoal = localStorage.getItem('supertech-ai-member-goal');
    if (savedGoal) setGoal(savedGoal);
    setProfileLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    getIndependentPersonalAIStatus()
      .then((status) => {
        if (!active) return;
        const providerMessages: Record<string, string> = {
          not_configured: 'The Google Gemini API key is not configured on the secure server.',
          configured_unverified: 'The Gemini key is configured, but a live response has not yet been verified. Send a message to test the connection.',
          invalid_api_key: 'Google Gemini rejected its API key. The platform team must correct the secure server secret.',
          personal_ai_provider_auth_failed: 'Google Gemini rejected the server API key or its permissions. The platform team must check the secure server configuration.',
          model_access_denied: 'The Google AI account does not have access to the selected Gemini model.',
          model_unavailable: 'The selected Gemini model is unavailable. The platform team must choose an available model.',
          quota_or_rate_limit: 'Google Gemini reported a quota or rate limit. Please try again later.',
          personal_ai_quota_or_rate_limit: 'Google Gemini reported a quota or rate limit. Please try again later.',
          provider_network_error: 'Google Gemini could not be reached from the server.',
          personal_ai_upstream_unavailable: 'Google Gemini is temporarily unavailable. Please retry shortly.',
          personal_ai_empty_response: 'Google Gemini returned an empty response. Please retry.',
          provider_error: 'Google Gemini returned an unexpected service error.',
        };
        const ready = status.configured && status.providerStatus === 'ready';
        const configuredUnverified = status.configured && status.providerStatus === 'configured_unverified';
        setServiceStatus(ready ? 'connected' : configuredUnverified ? 'configured' : 'unavailable');
        setError(ready ? '' : providerMessages[status.providerStatus] || 'The AI service is not ready. Please contact the SuperTech AI team.');
      })
      .catch((err) => {
        if (!active) return;
        setServiceStatus('unavailable');
        setError(err instanceof Error ? err.message : 'Could not verify AI service access.');
      });
    return () => { active = false; };
  }, []);

  const saveGoal = async () => {
    const cleanGoal = goal.trim().slice(0, 240);
    if (!cleanGoal) {
      setProfileMessage('Please enter a goal before saving.');
      return;
    }
    localStorage.setItem('supertech-ai-member-goal', cleanGoal);
    setGoal(cleanGoal);
    setSaved(true);
    setProfileMessage('Your goal is saved on this device. Chat history is kept only in this active conversation and is not stored to your account.');
  };
  const ask = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    const history: Array<{ role: 'user' | 'assistant'; content: string }> = messages.map((message) => ({
      role: message.role === 'member' ? 'user' as const : 'assistant' as const,
      content: message.text,
    }));
    setMessages((prev) => [...prev, { role: 'member', text: trimmed }]);
    setQuestion('');
    setError('');
    setLoading(true);
    setServiceStatus('checking');
    try {
      const data = await askIndependentPersonalAI({
        question: trimmed, goal, assets: recent, signalsCount, signalContext, history,
      });
      if (!data?.answer) throw new Error('No answer received. Please try again.');
      setServiceStatus('connected');
      setMessages((prev) => [...prev, { role: 'assistant', text: data.answer, sources: data.sources || [] }]);
      if (autoSpeak) speak(data.answer);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : '';
      const providerMessages: Record<string, string> = {
        personal_ai_provider_auth_failed: 'Google Gemini rejected the secure API key. The platform team must check the server secret.',
        personal_ai_model_unavailable: 'The configured Gemini model is not available to this API key. The platform team must select an enabled model.',
        personal_ai_quota_or_rate_limit: 'Gemini has reached its current quota or rate limit. Please try again later.',
        personal_ai_request_rejected: 'Gemini rejected this request configuration. The platform team needs to review the model and tool settings.',
        personal_ai_incomplete_response: 'Gemini did not complete the response. Please try again.',
        personal_ai_upstream_unavailable: 'Gemini is temporarily unavailable. Please try again shortly.',
      };
      const message = providerMessages[rawMessage] || rawMessage || 'Could not connect to your AI companion. Try again.';
      setServiceStatus('unavailable');
      setError(message);
      setMessages((prev) => [...prev, { role: 'assistant', text: 'I couldn’t reach my AI service right now. Please try again shortly.' }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="personal-ai-shell mt-7 space-y-5">
      <section className="personal-ai-hero relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.14] via-surface/[0.04] to-surface/[0.015] p-5 shadow-lg sm:p-7">
        <div className="personal-ai-orbit personal-ai-orbit-gold" aria-hidden="true" /><div className="personal-ai-orbit personal-ai-orbit-blue" aria-hidden="true" /><div className="absolute -right-14 -top-14 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10"><BrainCircuit className="h-6 w-6 text-accent" /></div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">Your personal intelligence</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Your SuperTech AI Companion.</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">Your intelligent partner across markets, strategies, learning and trading discipline. Research the live web, inspect links, calculate with code and interpret the signal context available to your account.</p>
          </div>
        </div>
        <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-line/10 bg-canvas/50 p-3.5"><p className="text-xs text-ink-3">Markets you're watching</p><p className="mt-1 text-xl font-bold text-ink">{monitoredAssets.length}</p></div>
          <div className="rounded-2xl border border-line/10 bg-canvas/50 p-3.5"><p className="text-xs text-ink-3">Current signal count</p><p className="mt-1 text-xl font-bold text-ink">{signalsCount}</p></div>
          <div className="col-span-2 rounded-2xl border border-line/10 bg-canvas/50 p-3.5 sm:col-span-1"><p className="text-xs text-ink-3">AI companion</p><p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink"><Sparkles className="h-4 w-4 text-accent" />{serviceStatus === 'checking' ? 'Connecting…' : serviceStatus === 'connected' ? 'Connected' : serviceStatus === 'configured' ? 'Configured · not verified' : serviceStatus === 'unavailable' ? 'Temporarily unavailable' : 'Not yet checked'}</p><p className="mt-1 text-[11px] text-ink-3">{serviceStatus === 'connected' ? 'Google Gemini has returned a response successfully.' : serviceStatus === 'configured' ? (error || 'Gemini is configured; send a message to verify it.') : serviceStatus === 'unavailable' ? (error || 'The AI provider is unavailable.') : 'Checking secure Google Gemini configuration…'}</p></div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
          <div className="flex items-center gap-2"><Target className="h-4 w-4 text-accent" /><h2 className="text-base font-semibold text-ink">Your personal goal</h2></div>
          <p className="mt-1 text-sm text-ink-2">Your goal helps shape your AI guidance and is stored locally on this device.</p>
          <textarea value={goal} onChange={(e) => { setGoal(e.target.value); setSaved(false); }} rows={3} maxLength={240} className="mt-3 w-full resize-y rounded-xl border border-line/15 bg-canvas/60 p-3 text-sm text-ink outline-none focus:border-accent/50" placeholder="What are you working toward?"/>
          <button type="button" onClick={() => void saveGoal()} disabled={profileLoading} className="mt-3 rounded-xl border border-accent/25 bg-accent/10 px-4 py-2 text-sm font-semibold text-accent disabled:opacity-50">{profileLoading ? 'Loading preferences…' : saved ? 'Preferences saved ✓' : 'Save my preferences'}</button>
          {profileMessage && <p role="status" className="mt-2 text-xs text-ink-3">{profileMessage}</p>}
          <div className="mt-5 rounded-xl border border-line/10 bg-canvas/40 p-3"><p className="text-xs font-semibold text-ink-3">YOUR WATCHLIST</p><div className="mt-2 flex flex-wrap gap-2">{recent.length ? recent.map((asset) => <span key={asset} className="rounded-full border border-line/15 px-2.5 py-1 text-xs text-ink-2">{asset}</span>) : <span className="text-xs text-ink-3">Choose markets on your dashboard to personalize your space.</span>}</div></div>
        </div>
        <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
          <h2 className="text-base font-semibold text-ink">A few ways I can guide you</h2>
          <div className="mt-3 space-y-2">{starters.map(({ icon: Icon, title, prompt }) => <button key={title} onClick={() => void ask(prompt)} className="flex w-full items-center gap-3 rounded-xl border border-line/10 bg-canvas/40 p-3 text-left transition hover:border-accent/25"><Icon className="h-4 w-4 shrink-0 text-accent"/><span className="text-sm font-medium text-ink">{title}</span></button>)}</div>
          <p className="mt-3 text-xs text-ink-3">Powered by Gemini with URL reading and code execution. Live Google Search can be enabled separately on a paid Gemini tier. AI guidance is informational, not trade instructions or guarantees.</p>
        </div>
      </section>

      <section className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2"><MessageCircle className="h-4 w-4 text-accent"/><h2 className="font-semibold text-ink">Talk with your Gemini AI companion</h2><button type="button" onClick={() => setMessages([])} className="ml-auto text-xs text-ink-3 hover:text-ink">Clear conversation</button></div>
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-accent/15 bg-canvas/35 p-3">
          <label className="flex items-center gap-2 text-xs font-medium text-ink"><input type="checkbox" checked={autoSpeak} onChange={(e) => { setAutoSpeak(e.target.checked); localStorage.setItem('supertech-ai-companion-auto-speak', String(e.target.checked)); if (!e.target.checked) stopSpeaking(); }} className="accent-current"/> Speak replies automatically</label>
          <label className="flex items-center gap-2 text-xs text-ink-2">Voice<select value={speechVoice} onChange={(e) => setSpeechVoice(e.target.value)} disabled={!speechSupported || !speechVoices.length} className="max-w-[150px] rounded-lg border border-line/15 bg-canvas px-2 py-1 text-xs text-ink"><option value="">Default voice</option>{speechVoices.map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}</select></label>
          <label className="flex items-center gap-2 text-xs text-ink-2">Speed<select value={speechRate} onChange={(e) => setSpeechRate(Number(e.target.value))} className="rounded-lg border border-line/15 bg-canvas px-2 py-1 text-xs text-ink"><option value={0.8}>0.8×</option><option value={1}>1×</option><option value={1.15}>1.15×</option><option value={1.3}>1.3×</option></select></label>
          <button type="button" onClick={stopSpeaking} disabled={!speechSupported || !speaking} className="ml-auto flex items-center gap-1 rounded-lg border border-line/15 px-2.5 py-1.5 text-xs text-ink-2 disabled:opacity-40"><VolumeX className="h-3.5 w-3.5"/> Stop voice</button>
          {!speechSupported && <p className="w-full text-[11px] text-amber-400">Voice playback is not supported by this browser.</p>}
        </div>
        <div className="max-h-80 space-y-3 overflow-y-auto rounded-xl bg-canvas/30 p-3">
          {messages.length === 0 && <div className="py-5 text-center text-sm text-ink-3">Ask a question or choose a prompt. Your Companion uses your goal, watchlist and available signal context to respond. It does not place trades.</div>}
          {messages.map((message, index) => <div key={index} className={'max-w-[92%] rounded-2xl p-3 text-sm leading-relaxed ' + (message.role === 'member' ? 'ml-auto bg-accent/10 text-ink' : 'mr-auto border border-line/10 bg-surface/[0.08] text-ink-2')}><p className="whitespace-pre-wrap">{message.text}</p>{message.role === 'assistant' && <button type="button" onClick={() => speak(message.text)} disabled={!speechSupported} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-accent/20 px-2.5 py-1 text-[11px] font-semibold text-accent disabled:opacity-40"><Volume2 className="h-3.5 w-3.5"/> Speak reply</button>}{message.sources?.length ? <div className="mt-3 border-t border-line/10 pt-2"><p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-ink-3">Sources</p><div className="flex flex-wrap gap-2">{message.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-accent/20 px-2 py-1 text-[11px] text-accent underline-offset-2 hover:underline">{source.title}</a>)}</div></div> : null}</div>)}
        </div>
        {loading && <p className="mt-2 text-xs text-ink-3 animate-pulse">Gemini is preparing your response…</p>}
        {error && <p className="mt-2 text-xs text-amber-400">{error}</p>}
        <form onSubmit={(e) => { e.preventDefault(); void ask(question); }} className="mt-3 flex items-end gap-2"><textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} maxLength={500} placeholder="Ask your SuperTech AI Companion…" className="min-w-0 flex-1 resize-none rounded-xl border border-line/15 bg-canvas/60 p-3 text-sm text-ink outline-none focus:border-accent/50"/><button type="submit" disabled={!question.trim() || loading} aria-label="Send question" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-canvas disabled:opacity-40"><Send className="h-4 w-4"/></button></form>
      </section>
    </main>
  );
}
