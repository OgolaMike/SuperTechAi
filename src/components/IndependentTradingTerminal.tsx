import { Suspense, useEffect, useMemo, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { formatLocalDateTime } from '@/lib/localTime';
import { AppwriteMembershipAdmin } from '@/components/AppwriteMembershipAdmin';
import { MembershipPaymentPanel } from '@/components/MembershipPaymentPanel';
import { AccountHub } from '@/components/AccountHub';
import { MemberAvatarButton } from '@/components/MemberProfileDialBox';
import { IndependentFinancePanel } from '@/components/IndependentFinancePanel';
import { AppwriteNetworkPanel } from '@/components/AppwriteNetworkPanel';
import { SessionContext } from '@/lib/sessionContext';
import { AmbientBackground } from '@/components/AmbientBackground';
import { IndependentAssetSelector } from '@/components/IndependentAssetSelector';
import { HeaderBrand, StatusBar } from '@/components/StatusBar';
import { ViewNav, type View } from '@/components/ViewNav';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Toasts } from '@/components/Toasts';
import { DashboardView } from '@/components/DashboardView';
import { BacktestWorkspace } from '@/components/BacktestWorkspace';
import { TradeChallengePanel } from '@/components/TradeChallengePanel';
import { BubbleHistory } from '@/components/BubbleHistory';
import { AnalysisPanel } from '@/components/AnalysisPanel';
import { NewsIntelligence } from '@/components/NewsIntelligence';
import { DerivMarket } from '@/components/DerivMarket';
import { ExchangeMarkets } from '@/components/ExchangeMarkets';
import { CryptoMovers } from '@/components/CryptoMovers';
import { PendingOrdersPanel } from '@/components/PendingOrdersPanel';
import { SuperSignalPanel } from '@/components/SuperSignalPanel';
import { BreakRetestPanel } from '@/components/BreakRetestPanel';
import { ThreeHourWickStrategy } from '@/components/ThreeHourWickStrategy';
import { FiveMinuteMomentum } from '@/components/FiveMinuteMomentum';
import { IndependentOptionsBoard } from '@/components/IndependentOptionsBoard';
import { IndependentBrokerConnections } from '@/components/IndependentBrokerConnections';
import { PersonalAIExperience } from '@/components/PersonalAIExperience';
import { IndependentAcademy } from '@/components/IndependentAcademy';
import { SuperTechConnect } from '@/components/SuperTechConnect';
import { AppwriteOwnersWorkspace } from '@/components/AppwriteOwnersWorkspace';
import { MarketingStudio } from '@/components/MarketingStudio';
import { IndependentAlertSettings } from '@/components/IndependentAlertSettings';
import { MarketStructureSarPanel } from '@/components/MarketStructureSarPanel';
import { StrategyConfluencePanel } from '@/components/StrategyConfluencePanel';
import { buildIndependentStrategyAssessments } from '@/lib/independentStrategies';
import { evaluateStrategyConfluence } from '@/lib/strategyConfluence';
import { useDerivSignals } from '@/hooks/useDerivSignals';
import { useSignalAlerts } from '@/hooks/useSignalAlerts';
import { useBreakRetestAlerts } from '@/hooks/useBreakRetestAlerts';
import { useSuperSignalRecords } from '@/hooks/useSuperSignalRecords';
import { usePendingOrderAlerts } from '@/hooks/usePendingOrderAlerts';
import { useSignalRecordSync } from '@/hooks/useSignalRecordSync';
import { useTheme } from '@/hooks/useTheme';
import { playAlertTone } from '@/lib/alertSound';
import { ensureNotificationPermission } from '@/lib/deviceNotify';
import { trainSignalLearningModel, type SignalLearningModel } from '@/lib/aiLearning';
import { buildSuperSignals } from '@/lib/intelligence';
import { fetchSignalRecords, type SignalRecordRow } from '@/lib/signalRecords';
import { buildStopOrderIdeas } from '@/lib/stopOrders';
import { flattenSignals } from '@/lib/signals';
import { DEFAULT_ASSET, TIMEFRAMES, ULTRA_FAST_CHART_TIMEFRAMES } from '@/lib/sma';
import { loadMemberAlertModes } from '@/lib/alertPreferences';

const ASSET_KEY='supertech-selected-assets';
const SOUND_KEY='supertech-signal-sounds';
type Props={email:string;userId:string;isAdmin?:boolean};
function readSelected():string[]{try{const value=JSON.parse(localStorage.getItem(ASSET_KEY)??'[]');if(Array.isArray(value)&&value.every(x=>typeof x==='string')&&value.length)return [...new Set(value)].slice(0,10)}catch{/* Invalid saved selection; use the default market. */}return[DEFAULT_ASSET]}
function epoch(){return Math.floor(Date.now()/1000)}

export function IndependentTradingTerminal({email,userId,isAdmin=false}:Props){
 const context={session:{access_token:'',user:{id:userId,email,user_metadata:{}}},isAdmin};
 return <SessionContext.Provider value={context}><IndependentTradingWorkspace email={email} userId={userId} isAdmin={isAdmin}/></SessionContext.Provider>;
}

function IndependentTradingWorkspace({email,userId,isAdmin=false}:Props){
 const [view,setView]=useState<View>('dashboard');
 const [dashboardTimeframe,setDashboardTimeframe]=useState('H4');
 const [landscapeMode,setLandscapeMode]=useState(false);
 const [orientationHint,setOrientationHint]=useState('');
 useEffect(()=>{
  const media=window.matchMedia('(orientation: landscape)');
  const sync=()=>setLandscapeMode(Boolean(document.fullscreenElement)||media.matches);
  media.addEventListener?.('change',sync);
  window.addEventListener('orientationchange',sync);
  document.addEventListener('fullscreenchange',sync);
  sync();
  return()=>{media.removeEventListener?.('change',sync);window.removeEventListener('orientationchange',sync);document.removeEventListener('fullscreenchange',sync)};
 },[]);
 const toggleLandscapeMode=async()=>{
  const orientation=window.screen.orientation as ScreenOrientation & {lock?:(value:'landscape')=>Promise<void>;unlock?:()=>void};
  if(landscapeMode){
   orientation.unlock?.();
   if(document.fullscreenElement){try{await document.exitFullscreen()}catch{/* Fullscreen may already have been dismissed by the browser. */}}
   setOrientationHint('');
   return;
  }
  try{
   const workspace=document.querySelector<HTMLElement>('.supertech-workspace');
   if(!document.fullscreenElement&&workspace?.requestFullscreen)await workspace.requestFullscreen();
   if(orientation.lock)await orientation.lock('landscape');
   else setOrientationHint('For landscape, enable Auto-rotate in Quick Settings and turn your phone sideways.');
  }catch{
   setOrientationHint('Automatic rotation is restricted by this browser. Enable Auto-rotate in Quick Settings and turn your phone sideways.');
  }
 };
 useEffect(()=>{const handleServiceNavigation=(event:Event)=>setView((event as CustomEvent<View>).detail);window.addEventListener('supertech:navigate',handleServiceNavigation);return()=>window.removeEventListener('supertech:navigate',handleServiceNavigation)},[]);
 const [selectedSymbols,setSelectedSymbols]=useState<string[]>(readSelected);
 const [soundsEnabled,setSoundsEnabled]=useState(()=>localStorage.getItem(SOUND_KEY)==='true');
 const [alertReady,setAlertReady]=useState(false);
 const [now,setNow]=useState(epoch);
 const [aiModel,setAiModel]=useState<SignalLearningModel>(()=>trainSignalLearningModel([]));
 const [simpleRecords,setSimpleRecords]=useState<SignalRecordRow[]>([]);
 const {theme,toggle:toggleTheme}=useTheme();
 const {assets,states,status,lastTick,prices,loaded}=useDerivSignals(selectedSymbols);
 const pendingIdeas=useMemo(()=>buildStopOrderIdeas(assets,states,prices,aiModel,now),[assets,states,prices,aiModel,now]);
 const pendingAlerts=usePendingOrderAlerts(pendingIdeas,loaded&&alertReady,soundsEnabled);
 useEffect(()=>{let cancelled=false;loadMemberAlertModes(userId).finally(()=>{if(!cancelled)setAlertReady(true)});return()=>{cancelled=true}},[userId]);
 const assetMap=useMemo(()=>new Map(assets.map(asset=>[asset.symbol,asset])),[assets]);
 const views=useMemo(()=>flattenSignals(assets,states),[assets,states]);
 const simpleLiveReads=useMemo(()=>[...new Map(views.map(item=>[`${item.symbol}|${item.granularity}`,item])).values()].sort((a,b)=>a.granularity-b.granularity||a.symbol.localeCompare(b.symbol)),[views]);
 const superSignals=useMemo(()=>buildSuperSignals(assets,states,now),[assets,states,now]);
 const strategyAssessments=useMemo(()=>buildIndependentStrategyAssessments(assets,states,views,pendingIdeas,superSignals,now),[assets,states,views,pendingIdeas,superSignals,now]);
 const strategyConfluence=useMemo(()=>evaluateStrategyConfluence(strategyAssessments,now),[strategyAssessments,now]);
 // Analyse every supported timeframe, but the alert hook only emits notifications from M30 upward.
 const signalAlerts=useSignalAlerts(views,loaded&&alertReady,soundsEnabled);
 const breakAlerts=useBreakRetestAlerts(assets,states,prices,loaded&&alertReady,soundsEnabled);
 const superHistory=useSuperSignalRecords(superSignals,loaded,states);
 const sync=useSignalRecordSync(views,loaded);
 useEffect(()=>{let cancelled=false;fetchSignalRecords().then(rows=>{if(!cancelled){setSimpleRecords(rows);setAiModel(trainSignalLearningModel(rows))}}).catch(()=>{if(!cancelled){setSimpleRecords([]);setAiModel(trainSignalLearningModel([]))}});return()=>{cancelled=true}},[sync.version]);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(epoch()),3000);return()=>window.clearInterval(timer)},[]);
 const updateSelected=(symbols:string[])=>{const next=[...new Set(symbols)].slice(0,10);setSelectedSymbols(next);localStorage.setItem(ASSET_KEY,JSON.stringify(next))};
 const monitorAsset=(symbol:string)=>{updateSelected([symbol]);setView('dashboard')};
 const openChart=(symbol:string,granularity?:number)=>{updateSelected([symbol]);if(granularity!=null){const match=TIMEFRAMES.concat(ULTRA_FAST_CHART_TIMEFRAMES).find(item=>item.granularity===granularity);if(match)setDashboardTimeframe(match.label)}setView('dashboard');window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>document.getElementById(`asset-dashboard-${encodeURIComponent(symbol)}`)?.scrollIntoView({behavior:'smooth',block:'start'})))};
 const toggleSounds=()=>{const next=!soundsEnabled;setSoundsEnabled(next);localStorage.setItem(SOUND_KEY,String(next));if(next){playAlertTone('BUY');ensureNotificationPermission()}};
 const commonAlerts=[...pendingAlerts.toasts,...breakAlerts.toasts,...signalAlerts.toasts];
 return <>
  <div className="supertech-workspace relative min-h-screen overflow-x-clip bg-canvas text-ink"><AmbientBackground/>
   <div className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 sm:py-10 lg:pb-10">
    <header className="workspace-header relative isolate overflow-visible rounded-[1.75rem] border border-line/15 bg-surface/[.035] p-3 shadow-[0_22px_70px_-48px_rgba(0,0,0,.85)] backdrop-blur-xl sm:p-4">
     <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-accent/70 to-transparent"/>
     <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-3 sm:px-2 sm:pb-4">
      <div className="flex min-w-0 items-center gap-3">
       <div className="brand-emblem relative grid h-[3.65rem] w-[3.65rem] shrink-0 place-items-center rounded-2xl border border-accent/25 bg-canvas/75 p-1 shadow-[0_0_28px_-12px_rgba(34,230,255,.55)] sm:h-[4.15rem] sm:w-[4.15rem]"><HeaderBrand/></div>
       <div className="min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-[.24em] text-accent/85 sm:text-[10px]">Intelligence workspace</p>
        <p className="mt-0.5 text-lg font-black tracking-[.12em] text-ink sm:text-xl">SUPERTECH <span className="text-accent">AI</span></p>
        <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[.12em] text-ink-3 sm:text-[10px]">Be part of the AI revolution.</p>
       </div>
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
       <span className="hidden max-w-52 truncate rounded-full border border-line/10 bg-canvas/45 px-3 py-2 text-[11px] text-ink-3 md:block">{email}</span>
       <button type="button" onClick={()=>void toggleLandscapeMode()} aria-pressed={landscapeMode} aria-label={landscapeMode?'Exit landscape mode':'Switch to landscape mode'} title={landscapeMode?'Exit landscape mode':'Switch to landscape mode'} className="landscape-mode-control inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-accent/25 bg-accent/[.07] px-2.5 text-[11px] font-bold text-accent hover:border-accent/50 hover:bg-accent/[.13]"><RotateCw className="h-4 w-4"/><span>{landscapeMode?'Exit':'Landscape'}</span></button>
       <MemberAvatarButton email={email} onOpen={()=>setView('referrals')}/>
       <ThemeToggle theme={theme} onToggle={toggleTheme}/>
       <button onClick={()=>window.dispatchEvent(new Event('supertech-independent-signout'))} className="rounded-xl border border-line/15 bg-canvas/35 px-3 py-2 text-xs font-semibold text-ink-2 hover:border-accent/35 hover:bg-surface/10">Sign out</button>
      </div>
     </div>
     <button type="button" onClick={()=>setView('trade-challenge')} aria-label="Open Challenge Centre with 11 trading challenges" aria-current={view==='trade-challenge'?'page':undefined} data-testid="terminal-challenge-centre" className="mb-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-amber-300/55 bg-gradient-to-r from-amber-300/15 via-yellow-400/10 to-amber-300/15 px-4 py-3 text-sm font-extrabold tracking-wide text-amber-200 shadow-[0_0_18px_rgba(245,190,65,.12)] transition-colors hover:border-amber-200 hover:bg-amber-300/20">
      <span aria-hidden="true">🏆</span><span>CHALLENGE CENTRE</span><span className="rounded-full border border-amber-200/40 bg-amber-200/10 px-2 py-0.5 text-[10px] font-black">11 CHALLENGES</span>
     </button>
     <div className="workspace-nav-divider flex flex-col gap-3 border-t border-line/10 pt-3 lg:flex-row lg:items-center lg:justify-between">
      <ViewNav view={view} isAdmin={isAdmin} onChange={setView}/>
      <IndependentAssetSelector assets={assets} selected={selectedSymbols} onChange={updateSelected} soundsEnabled={soundsEnabled} onToggleSounds={toggleSounds}/>
     </div>
    </header>
    {orientationHint&&<p role="status" className="mt-2 rounded-xl border border-accent/20 bg-accent/[.06] px-3 py-2 text-xs text-ink-2">{orientationHint}</p>}
    <div className="mt-6"><StatusBar status={status.status} detail={status.detail} lastTick={lastTick} monitoredCount={selectedSymbols.length} saveError={sync.error}/></div>
    <Suspense fallback={<div className="mt-8 min-h-[40vh] animate-pulse rounded-2xl border border-line/15 bg-surface/[0.025]"/>}>
     <div key={view} className="view-transition">
      {view==='dashboard'&&<DashboardView selectedSymbols={selectedSymbols} assetMap={assetMap} states={states} prices={prices} loaded={loaded} soundsEnabled={soundsEnabled} aiModel={aiModel} unifiedSignals={superSignals} initialTimeframe={dashboardTimeframe} onNavigate={setView}/>}
      {view==='trade-challenge'&&<TradeChallengePanel memberId={userId} />}
      {view==='backtest'&&<BacktestWorkspace assets={assets}/>}
      {view==='analysis'&&<AnalysisPanel assets={assets} states={states} prices={prices} superSignals={superSignals} pendingOrderIdeas={pendingIdeas} loaded={loaded} nowEpoch={now} initialSymbol={selectedSymbols[0]}/>}
      {view==='news'&&<NewsIntelligence/>}
      {view==='academy'&&<IndependentAcademy/>}
      {view==='connect'&&<SuperTechConnect isAdmin={isAdmin}/>}
      {view==='personal-ai'&&<PersonalAIExperience signalsCount={views.length} monitoredAssets={selectedSymbols} signalContext={views.filter(item=>!item.signal.outcome.closed).slice(0,12).map(item=>({symbol:item.symbol,timeframe:item.timeframe,direction:item.signal.direction,signalEpoch:item.signal.signalEpoch,status:item.signal.outcome.status,entry:item.signal.levels.entry,stopLoss:item.signal.levels.stopLoss,tp1:item.signal.levels.tp1,tp2:item.signal.levels.tp2,tp3:item.signal.levels.tp3}))}/>}
      {view==='super'&&<section className="mt-8"><div className="mb-5"><p className="text-xs font-semibold uppercase tracking-[.2em] text-accent">Super Signal</p><h2 className="text-xl font-semibold text-ink">One clear signal from 13 timeframes</h2><p className="mt-1 max-w-2xl text-sm text-ink-2">H4 sets the primary direction. All 13 readings must be fresh, at least eight of twelve supporting frames must agree, and no timeframe may oppose.</p></div><SuperSignalPanel signals={superSignals} timeframeSignals={views} records={superHistory.records} recordsLoading={superHistory.loading} recordsError={superHistory.error} onRefreshRecords={superHistory.refresh} prices={prices} loaded={loaded} aiModel={aiModel} states={states} onOpenDashboard={openChart}/></section>}
      {view==='strategies'&&<section className="mt-8 space-y-7"><div><p className="text-xs font-semibold uppercase tracking-[.2em] text-accent">Independent strategy engines</p><h2 className="mt-1 text-2xl font-semibold text-ink">Trading Strategies</h2><p className="mt-2 max-w-3xl text-sm text-ink-2">Each strategy calculates independently. Their outputs are compared for agreement; one strategy never rewrites another strategy's result.</p></div><StrategyConfluencePanel results={strategyConfluence}/><div className="grid gap-4 lg:grid-cols-3">{[['Break & Retest','A confirmed break, retest and rejection at a price level.'],['Triple Bottom / Triple Top','Independent three-test support and resistance patterns.'],['Market Structure SAR','Confirmed swing structure with Parabolic SAR direction change.'],['3H Wick Intelligence','H4 wick rejection validated against fresh Unified Signal direction.'],['Bollinger Signal Engine','Confirmed candle-close cross with entry, stop and three targets.'],['Thirty Minute Momentum','Standalone M30 higher-high / lower-low price action.']].map(([name,description])=><article key={name} className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><p className="text-sm font-semibold text-ink">{name}</p><p className="mt-2 text-xs leading-5 text-ink-2">{description}</p></article>)}</div><BreakRetestPanel assets={assets} states={states} prices={prices} onOpenDashboard={openChart}/><MarketStructureSarPanel assets={assets} states={states} nowEpoch={now} onOpenDashboard={openChart}/><ThreeHourWickStrategy assets={assets} states={states} unifiedSignals={superSignals} nowEpoch={now} selectedSymbol={selectedSymbols[0]}/><div className="border-t border-line/15 pt-5"><PendingOrdersPanel assets={assets} states={states} prices={prices} aiModel={aiModel} nowEpoch={now} loaded={loaded} onOpenDashboard={openChart}/></div></section>}
      {view==='break-retest'&&<BreakRetestPanel assets={assets} states={states} prices={prices} onOpenDashboard={openChart}/>}
      {view==='five-minute'&&<FiveMinuteMomentum asset={assetMap.get(selectedSymbols[0])} state={states[selectedSymbols[0]]?.[1800]} currentPrice={prices[selectedSymbols[0]]??null} nowEpoch={now} loaded={loaded}/>}
      {view==='options'&&<IndependentOptionsBoard assets={assets} states={states} prices={prices} signals={superSignals}/>}
      {view==='orders'&&<PendingOrdersPanel assets={assets} states={states} prices={prices} aiModel={aiModel} nowEpoch={now} loaded={loaded} onOpenDashboard={openChart}/>}
      {view==='crypto'&&<CryptoMovers assets={assets} states={states} prices={prices} selectedSymbols={selectedSymbols} onSelectAsset={(symbol)=>updateSelected([symbol])} onOpenDashboard={openChart}/>}
      {view==='exchange-markets'&&<ExchangeMarkets aiModel={aiModel} onNavigate={setView}/>}
      {view==='deriv-market'&&<DerivMarket assets={assets.filter(a=>a.exchange==='DERIV')} states={Object.fromEntries(Object.entries(states).filter(([symbol])=>assets.some(a=>a.symbol===symbol&&a.exchange==='DERIV')))} prices={Object.fromEntries(Object.entries(prices).filter(([symbol])=>assets.some(a=>a.symbol===symbol&&a.exchange==='DERIV')))} selectedSymbols={selectedSymbols} onMonitorAsset={monitorAsset} aiModel={aiModel}/>}
      {['ctrader','connections','mt5','binance','okx'].includes(view)&&<IndependentBrokerConnections/>}
      {view==='bubble-history'&&<BubbleHistory onOpenDashboard={(symbol)=>monitorAsset(symbol)}/>}
      {view==='records'&&<section className="mt-8 space-y-5">
       <header className="rounded-2xl border border-accent/20 bg-surface/[.035] p-5"><p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Simple Signals</p><h2 className="mt-1 text-xl font-semibold text-ink">Independent timeframe analysis</h2><p className="mt-2 text-sm text-ink-2">Live analysis remains available across every supported timeframe. Only saved history and notifications are restricted to M30 and higher.</p></header>
       <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold text-ink">Live timeframe reads</h3><p className="mt-1 text-xs text-ink-3">All supported timeframes · calculations remain active below M30.</p></div><span className="rounded-full border border-line/15 px-3 py-1 text-xs text-ink-2">{simpleLiveReads.length} active reads</span></div>
        {simpleLiveReads.length===0?<p className="text-sm text-ink-3">Waiting for confirmed timeframe signals.</p>:<div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{simpleLiveReads.map(item=><button key={item.key} type="button" onClick={()=>openChart(item.symbol,item.granularity)} className="rounded-xl border border-line/10 bg-surface/[.035] p-3 text-left hover:border-accent/30"><div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-ink">{item.assetName} · {item.timeframe}</span><span className={item.signal.direction==='BUY'?'text-xs font-black text-up':'text-xs font-black text-down'}>{item.signal.direction}</span></div><div className="mt-2 grid grid-cols-2 gap-1 text-xs"><span className="text-ink-3">Entry</span><span className="text-right font-mono text-ink">{item.signal.levels.entry.toFixed(item.digits)}</span><span className="text-ink-3">Stop-loss</span><span className="text-right font-mono text-down">{item.signal.levels.stopLoss.toFixed(item.digits)}</span><span className="text-ink-3">TP1 / TP2 / TP3</span><span className="text-right font-mono text-up">{item.signal.levels.tp1.toFixed(item.digits)} / {item.signal.levels.tp2.toFixed(item.digits)} / {item.signal.levels.tp3.toFixed(item.digits)}</span></div><p className="mt-2 text-[10px] text-ink-3">{formatLocalDateTime(item.signal.signalEpoch*1000)} · {item.signal.outcome.status}</p></button>)}</div>}
       </section>
       <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold text-ink">Saved Simple Signals history</h3><p className="mt-1 text-xs text-ink-3">M30 and higher only · lower-timeframe calculations are never removed.</p></div><span className="rounded-full border border-line/15 px-3 py-1 text-xs text-ink-2">{simpleRecords.length} saved</span></div>
        {simpleRecords.length===0?<p className="text-sm text-ink-3">No M30+ records are available yet.</p>:simpleRecords.slice(0,30).map(row=><div key={row.signal_key} className="flex flex-wrap items-center justify-between gap-2 border-t border-line/10 py-3 text-xs"><span className="font-semibold text-ink">{row.asset_name} · {row.timeframe} · {row.direction}</span><span className="text-ink-3">{formatLocalDateTime(row.signal_epoch*1000)} · {row.status}</span></div>)}
       </section>
      </section>}
      {view==='alerts'&&<IndependentAlertSettings userId={userId} assets={assets} soundsEnabled={soundsEnabled} onToggleSounds={toggleSounds}/>}
      {view==='admin'&&isAdmin&&<AppwriteMembershipAdmin/>}
      {view==='smart-community'&&<MembershipPaymentPanel/>}
      {view==='referrals'&&<AccountHub/>}
      {view==='earnings'&&<IndependentFinancePanel/>}
      {view==='network'&&<AppwriteNetworkPanel/>}
      {view==='governance'&&isAdmin&&<AppwriteOwnersWorkspace/>}
       {view==='marketing'&&isAdmin&&<MarketingStudio/>}
       {view==='finance'&&<section className="mt-8 space-y-4"><div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Company finance</p><h2 className="mt-1 text-xl font-semibold text-ink">Financial records</h2><p className="mt-2 text-sm text-ink-2">Member ledger and commission records are displayed below. Payment verification is managed in Approvals. Commission distribution and withdrawals remain disabled until the company finance rules and reconciliation controls are fully implemented.</p></div><IndependentFinancePanel/></section>}
     </div>
    </Suspense>
    <footer className="mt-10 rounded-2xl border border-line/10 bg-surface/[.03] p-5 text-xs leading-relaxed text-ink-2"><p className="font-medium text-ink">Trading involves risk. Past signals do not guarantee future results.</p><p className="mt-1">Signals and tracked ideas are not proof of broker execution.</p></footer>
   </div>
   <Toasts toasts={commonAlerts} onDismiss={id=>{signalAlerts.dismiss(id);breakAlerts.dismiss(id);pendingAlerts.dismiss(id)}} onOpenChart={openChart}/>
  </div>
 </>
}
