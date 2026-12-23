import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Mic, MicOff, Radio, Search, Volume2 } from 'lucide-react';
import type { Asset } from '@/lib/sma';
import type { View } from '@/components/ViewNav';

type Props = {
  assets: Asset[];
  onMonitorAsset: (symbol: string) => void;
  onNavigate: (view: View) => void;
};

type RecognitionResult = { transcript: string };
type RecognitionEvent = { results: ArrayLike<ArrayLike<RecognitionResult>> };
type RecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getRecognitionConstructor(): (new () => RecognitionInstance) | null {
  const browser = window as unknown as {
    SpeechRecognition?: new () => RecognitionInstance;
    webkitSpeechRecognition?: new () => RecognitionInstance;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition ?? null;
}

export function VoiceTradingWorkspace({ assets, onMonitorAsset, onNavigate }: Props) {
  const [command, setCommand] = useState('');
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const [message, setMessage] = useState('Choose a command or use your microphone.');
  const [recent, setRecent] = useState<string[]>([]);
  const recognitionRef = useRef<RecognitionInstance | null>(null);
  const recognitionConstructor = useMemo(() => getRecognitionConstructor(), []);

  useEffect(() => {
    setSupported(Boolean(recognitionConstructor));
    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, [recognitionConstructor]);

  const execute = (raw: string) => {
    const text = raw.trim().toLowerCase().replace(/[.!?]+$/g, '');
    if (!text) return;
    setCommand(raw);
    setRecent((current) => [raw, ...current].slice(0, 5));

    const navigation: Array<{ phrases: string[]; view: View; label: string }> = [
      { phrases: ['home', 'dashboard', 'go home', 'open home'], view: 'dashboard', label: 'Home dashboard' },
      { phrases: ['my universe', 'trading universe', 'watchlist', 'open watchlist'], view: 'trading-universe', label: 'My Trading Universe' },
      { phrases: ['strategy studio', 'dissect strategies', 'strategy lessons'], view: 'strategy-studio', label: 'Strategy Dissection Studio' },
      { phrases: ['backtest', 'open backtest'], view: 'backtest', label: 'Backtest' },
      { phrases: ['account analysis', 'trading performance'], view: 'account-analysis', label: 'Account Analysis' },
      { phrases: ['signals', 'super signals'], view: 'super', label: 'Super Signals' },
      { phrases: ['academy', 'learning academy'], view: 'academy', label: 'Academy' },
      { phrases: ['orders', 'pending orders'], view: 'orders', label: 'Orders' },
      { phrases: ['news', 'market news'], view: 'news', label: 'News' },
    ];
    const target = navigation.find((item) => item.phrases.some((phrase) => text === phrase || text.includes(phrase)));
    if (target) {
      onNavigate(target.view);
      setMessage('Opening ' + target.label + '.');
      return;
    }

    const marketQuery = text.replace(/^(open|show|chart|monitor|select|find)\s+/i, '').trim();
    const match = assets.find((asset) => asset.symbol.toLowerCase() === marketQuery)
      ?? assets.find((asset) => asset.name.toLowerCase() === marketQuery)
      ?? assets.find((asset) => asset.symbol.toLowerCase().includes(marketQuery) || asset.name.toLowerCase().includes(marketQuery));
    if (match) {
      onMonitorAsset(match.symbol);
      setMessage('Opening ' + match.name + ' (' + match.symbol + ') on the live chart.');
      return;
    }
    setMessage('I could not match that command. Try “open Gold”, “show my universe” or “open Backtest”.');
  };

  const startListening = () => {
    if (!recognitionConstructor) {
      setMessage('Voice recognition is not available in this browser. Use the command box below.');
      return;
    }
    try {
      recognitionRef.current?.stop();
      const recognition = new recognitionConstructor();
      recognition.lang = 'en-KE';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const spoken = event.results[0]?.[0]?.transcript ?? '';
        if (spoken) execute(spoken);
      };
      recognition.onerror = (event) => {
        setListening(false);
        setMessage(event.error === 'not-allowed'
          ? 'Microphone permission was denied. Allow microphone access in your browser settings or type a command.'
          : 'Voice recognition stopped. You can try again or type a command.');
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
      setMessage('Listening… say a market name or a workspace command.');
    } catch {
      setListening(false);
      setMessage('Could not start microphone recognition. Check browser microphone permissions.');
    }
  };

  return (
    <section className="mt-8 space-y-6" data-testid="voice-trading-workspace">
      <header className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.15] via-surface/[0.04] to-sky-500/[0.08] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent"><Radio className="h-4 w-4" /> Hands-free navigation · your command</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">Voice Trading Workspace</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">Navigate SuperTech AI and open instruments using short spoken commands. This first release is deliberately limited to navigation and chart selection; it cannot place, modify or close broker orders.</p>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.7fr)]">
        <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-5 sm:p-7">
          <div className="flex flex-col items-center text-center">
            <div className={`relative grid h-36 w-36 place-items-center rounded-full border ${listening ? 'border-accent/70 bg-accent/10 shadow-[0_0_55px_rgba(40,150,255,.22)]' : 'border-line/20 bg-canvas/40'}`}>
              {listening && <span className="absolute inset-2 animate-ping rounded-full border border-accent/30" />}
              <div className="relative grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-accent/25 to-sky-500/10 text-accent">
                {listening ? <Volume2 className="h-10 w-10" /> : <Mic className="h-10 w-10" />}
              </div>
            </div>
            <p className="mt-5 text-lg font-black text-ink">{listening ? 'Listening for your command' : 'Speak to SuperTech AI'}</p>
            <p className="mt-2 max-w-md text-sm text-ink-3">{message}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={startListening} disabled={listening || !supported} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-black text-slate-950 disabled:opacity-40"><Mic className="h-4 w-4" /> Start listening</button>
              <button type="button" onClick={() => { recognitionRef.current?.stop(); setListening(false); setMessage('Microphone stopped.'); }} disabled={!listening} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line/20 px-4 text-xs font-bold text-ink-2 disabled:opacity-40"><MicOff className="h-4 w-4" /> Stop</button>
            </div>
            {!supported && <p className="mt-3 text-xs text-warn">Live speech recognition is not supported in this browser. Typed commands remain available.</p>}
          </div>

          <form className="mt-7 border-t border-line/10 pt-5" onSubmit={(event) => { event.preventDefault(); execute(command); }}>
            <label className="text-xs font-bold text-ink-2" htmlFor="voice-command-input">Or type a command</label>
            <div className="mt-2 flex gap-2">
              <input id="voice-command-input" value={command} onChange={(event) => setCommand(event.target.value)} placeholder="e.g. Open Gold or show my universe" className="min-h-11 min-w-0 flex-1 rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink" />
              <button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-accent/30 px-4 text-xs font-bold text-accent"><Command className="h-4 w-4" /> Run</button>
            </div>
          </form>
        </section>

        <aside className="space-y-4">
          <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-5">
            <h2 className="font-black text-ink">Try these commands</h2>
            <div className="mt-3 space-y-2">
              {['Open Gold', 'Show my universe', 'Open Strategy Studio', 'Open Backtest', 'Show Super Signals', 'Open Academy', 'Open Orders'].map((example) => <button key={example} type="button" onClick={() => execute(example)} className="flex min-h-10 w-full items-center justify-between rounded-xl border border-line/10 bg-canvas/25 px-3 text-left text-xs font-semibold text-ink-2 hover:border-accent/30"><span>{example}</span><Search className="h-3.5 w-3.5 text-accent" /></button>)}
            </div>
          </section>
          <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-5">
            <h2 className="font-black text-ink">Recent commands</h2>
            {recent.length ? <ul className="mt-3 space-y-2">{recent.map((item, index) => <li key={index} className="rounded-lg bg-canvas/25 px-3 py-2 text-xs text-ink-2">{item}</li>)}</ul> : <p className="mt-2 text-xs text-ink-3">Your recent commands will appear here.</p>}
          </section>
        </aside>
      </div>
      <p className="rounded-2xl border border-warn/25 bg-warn/[0.06] p-4 text-xs leading-relaxed text-ink-2">Microphone access is controlled by your browser and device. Speech recognition availability varies by browser and may use the browser provider's speech service. No order execution is enabled from voice commands.</p>
    </section>
  );
}

export default VoiceTradingWorkspace;
