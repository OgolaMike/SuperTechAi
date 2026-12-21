import { useEffect, useRef, useState } from 'react';
import { AudioLines, Bot, LoaderCircle, Mic, Send, ShieldCheck, Trash2, Volume2, VolumeX } from 'lucide-react';
import {
  clearIndependentAIHistory, getIndependentAIGoal, getIndependentAIHistory,
  saveIndependentAIGoal, sendIndependentAIMessage, type IndependentAIMessage,
} from '@/lib/independentApi';

type SpeechRecognitionResult = { [index: number]: { transcript: string }; isFinal: boolean };
type SpeechRecognitionEvent = { resultIndex: number; results: ArrayLike<SpeechRecognitionResult> };
type Recognition = { lang: string; interimResults: boolean; onresult: ((event: SpeechRecognitionEvent) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export function IndependentAICompanion() {
  const [goal, setGoal] = useState('Build consistent trading habits and protect my capital');
  const [messages, setMessages] = useState<IndependentAIMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<Recognition | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getIndependentAIGoal(), getIndependentAIHistory()])
      .then(([profile, history]) => {
        if (!active) return;
        setGoal(profile.goal || 'Build consistent trading habits and protect my capital');
        setConfigured(profile.configured);
        setMessages(history.messages || []);
      })
      .catch(() => { if (active) setNotice('AI Companion could not load your private profile. Please retry.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; recognitionRef.current?.stop(); };
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);

  const saveGoal = async () => {
    try {
      await saveIndependentAIGoal(goal.trim());
      setNotice('Your personal goal has been saved securely.');
    } catch { setNotice('Could not save your goal. Please try again.'); }
  };

  const speak = (text: string) => {
    if (!voiceEnabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const send = async () => {
    const message = draft.trim();
    if (!message || busy) return;
    setDraft('');
    setMessages(current => [...current, { role: 'user', content: message }]);
    setBusy(true);
    setNotice('');
    try {
      const result = await sendIndependentAIMessage(message);
      setMessages(result.messages);
      speak(result.reply);
    } catch (error) {
      setNotice(error instanceof Error && error.message === 'gemini_not_configured'
        ? 'Gemini is not configured on the secure service yet. The API key must be added as a Cloudflare Worker secret.'
        : 'The AI service could not answer right now. Your message has not been lost from this screen.');
    } finally { setBusy(false); }
  };

  const startVoice = () => {
    const speechWindow = window as SpeechWindow;
    const Constructor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Constructor) { setNotice('Voice input is not supported in this browser. You can still type your message.'); return; }
    const recognition = new Constructor();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = true;
    recognition.onresult = event => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) transcript += event.results[i][0].transcript;
      setDraft(transcript);
    };
    recognition.onerror = () => { setListening(false); setNotice('Voice input stopped. Please try again or type your message.'); };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const clearHistory = async () => {
    if (!window.confirm('Clear your saved AI conversation history? Your personal goal will remain.')) return;
    try {
      await clearIndependentAIHistory();
      setMessages([]);
      setNotice('Your saved conversation history has been cleared.');
    } catch { setNotice('Could not clear conversation history. Please retry.'); }
  };

  return (
    <section className="mt-7 space-y-5">
      <div className="relative overflow-hidden rounded-3xl border border-sky-400/20 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-5 text-white shadow-xl sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-sky-300/30 bg-sky-300/10 text-sky-200"><Bot className="h-6 w-6" /></div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[.22em] text-sky-300">SuperTech AI · Personal intelligence</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Your AI Trading Companion</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Build better trading habits, understand market concepts and strengthen your risk discipline with Gemini.</p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> Private to your account</span>
              <span className="rounded-full border border-white/10 px-2.5 py-1">Gemini · Server-side</span>
              <span className="rounded-full border border-white/10 px-2.5 py-1">No trade execution</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <aside className="space-y-4">
          <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">My trading goal</p>
            <p className="mt-2 text-sm leading-5 text-ink-2">Your companion uses this goal to shape its coaching and reminders.</p>
            <textarea value={goal} onChange={event => setGoal(event.target.value)} maxLength={500} rows={4} className="mt-4 w-full resize-y rounded-xl border border-line/20 bg-canvas px-3 py-3 text-sm text-ink outline-none transition focus:border-accent/60" placeholder="What do you want to improve?" />
            <button type="button" onClick={saveGoal} className="mt-3 w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:brightness-110">Save my goal</button>
          </div>
          <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-ink">Voice experience</p>
            <p className="mt-2 text-sm leading-5 text-ink-2">Use speech to ask a question and optionally hear Gemini's answer read aloud. Browser support varies.</p>
            <button type="button" onClick={() => { setVoiceEnabled(value => !value); if (voiceEnabled) window.speechSynthesis?.cancel(); }} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-line/20 px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface/[.07]">
              {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}{voiceEnabled ? 'Spoken replies enabled' : 'Enable spoken replies'}
            </button>
            {speaking && <p className="mt-2 flex items-center gap-2 text-xs text-sky-500"><AudioLines className="h-4 w-4" /> Speaking response…</p>}
          </div>
          <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-ink">Conversation privacy</p>
            <p className="mt-2 text-sm leading-5 text-ink-2">Your goal and recent chat are stored in private Appwrite service records linked to your verified account. You can clear the saved chat at any time.</p>
            <button type="button" onClick={clearHistory} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-rose-400/20 px-3 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/5"><Trash2 className="h-3.5 w-3.5" /> Clear saved conversation</button>
          </div>
        </aside>

        <div className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-line/15 bg-surface/[.025]">
          <div className="flex items-center justify-between border-b border-line/10 px-4 py-3">
            <div><p className="text-sm font-semibold text-ink">Companion chat</p><p className="text-[11px] text-ink-3">Your recent conversation is saved privately</p></div>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${configured ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'}`}>{configured ? 'Service configured' : 'Setup required'}</span>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {loading && <div className="flex items-center gap-2 text-sm text-ink-3"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading your companion…</div>}
            {!loading && messages.length === 0 && <div className="mx-auto mt-12 max-w-sm text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent"><Bot className="h-6 w-6" /></div><p className="mt-4 text-sm font-semibold text-ink">What would you like to work on today?</p><p className="mt-2 text-xs leading-5 text-ink-2">Try asking about position sizing, trading discipline, a market concept or how to build a repeatable trading plan.</p></div>}
            {messages.map((message, index) => <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'user' ? 'rounded-br-md bg-accent text-slate-950' : 'rounded-bl-md border border-line/15 bg-surface/[.07] text-ink'}`}>{message.content}</div></div>)}
            {busy && <div className="flex items-center gap-2 text-xs text-ink-3"><LoaderCircle className="h-4 w-4 animate-spin" /> Gemini is thinking…</div>}
            <div ref={bottomRef} />
          </div>
          <div className="border-t border-line/10 p-3 sm:p-4">
            {notice && <p role="status" className="mb-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-700 dark:text-amber-300">{notice}</p>}
            <div className="flex items-end gap-2">
              <button type="button" onClick={() => listening ? recognitionRef.current?.stop() : startVoice()} aria-label={listening ? 'Stop voice input' : 'Start voice input'} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line/20 ${listening ? 'bg-rose-500/10 text-rose-500' : 'text-ink-2 hover:bg-surface/[.07]'}`}><Mic className="h-5 w-5" /></button>
              <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} rows={2} maxLength={4000} placeholder="Ask your trading companion…" className="max-h-36 min-h-11 flex-1 resize-y rounded-xl border border-line/20 bg-canvas px-3 py-3 text-sm text-ink outline-none focus:border-accent/60" />
              <button type="button" onClick={() => void send()} disabled={busy || !draft.trim()} aria-label="Send message" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"><Send className="h-4 w-4" /></button>
            </div>
            <p className="mt-2 text-[10px] leading-4 text-ink-3">AI can make mistakes. Verify market information independently. This companion does not provide guaranteed returns or execute trades.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
