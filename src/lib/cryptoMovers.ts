export type CryptoMover={tradeDate:string;symbol:string;base:string;open:number;close:number;changePct:number;quoteVolume:number;volumeRank:number;source:string};
type BinanceTicker={symbol:string;lastPrice:string;openPrice:string;priceChangePercent:string;quoteVolume:string};
type BinanceKline=[number,string,string,string,string,string,number,string,string,string,string,string];
type OkxTicker={instId:string;last:string;open24h:string;volCcy24h:string};
type BybitTicker={symbol:string;lastPrice:string;prevPrice24h:string;price24hPcnt:string;turnover24h:string};
let liveCache:{value:CryptoMover[];expiresAt:number}|null=null;
let historyCache:{value:CryptoMover[];expiresAt:number}|null=null;
let livePending:Promise<CryptoMover[]>|null=null;
let historyPending:Promise<CryptoMover[]>|null=null;

async function proxyJson<T>(url:string):Promise<T>{
 const response=await fetch(`/api/market-proxy?url=${encodeURIComponent(url)}`,{headers:{accept:'application/json'},cache:'no-store'});
 if(!response.ok)throw new Error(`Market provider returned HTTP ${response.status}`);
 return await response.json() as T;
}
function rank(rows:CryptoMover[]):CryptoMover[]{
 const valid=rows.filter(row=>row.close>0&&row.open>0&&row.quoteVolume>0&&Number.isFinite(row.changePct));
 if(valid.length<10)throw new Error('Market provider returned too few valid USDT markets');
 const sorted=valid.sort((a,b)=>b.quoteVolume-a.quoteVolume).slice(0,200);
 sorted.forEach((row,index)=>{row.volumeRank=index+1});
 return sorted;
}
async function loadOkx():Promise<CryptoMover[]>{
 const response=await proxyJson<{code:string;data:OkxTicker[]}>('https://www.okx.com/api/v5/market/tickers?instType=SPOT');
 if(response.code!=='0'||!Array.isArray(response.data))throw new Error('OKX returned an invalid spot-market response');
 return rank(response.data.filter(row=>row.instId.endsWith('-USDT')).map(row=>{
  const close=Number(row.last),open=Number(row.open24h);
  return {tradeDate:new Date().toISOString().slice(0,10),symbol:row.instId.replace('-',''),base:row.instId.slice(0,-5),open,close,changePct:open>0?(close-open)/open*100:0,quoteVolume:Number(row.volCcy24h),volumeRank:0,source:'OKX'};
 }));
}
async function loadBybit():Promise<CryptoMover[]>{
 const response=await proxyJson<{retCode:number;result:{list:BybitTicker[]}}>('https://api.bybit.com/v5/market/tickers?category=spot');
 if(response.retCode!==0||!Array.isArray(response.result?.list))throw new Error('Bybit returned an invalid spot-market response');
 return rank(response.result.list.filter(row=>row.symbol.endsWith('USDT')).map(row=>{
  const close=Number(row.lastPrice),open=Number(row.prevPrice24h);
  return {tradeDate:new Date().toISOString().slice(0,10),symbol:row.symbol,base:row.symbol.slice(0,-4),open,close,changePct:open>0?(close-open)/open*100:Number(row.price24hPcnt)*100,quoteVolume:Number(row.turnover24h),volumeRank:0,source:'Bybit'};
 }));
}
async function loadBinance():Promise<CryptoMover[]>{
 const hosts=['https://data-api.binance.vision','https://api.binance.com','https://api1.binance.com','https://api2.binance.com','https://api3.binance.com'];
 let lastError:unknown=null;
 for(const host of hosts){
  try{
   const data=await proxyJson<BinanceTicker[]>(`${host}/api/v3/ticker/24hr`);
   if(!Array.isArray(data))throw new Error('Binance returned an unexpected market-data response');
   return rank(data.filter(row=>row.symbol.endsWith('USDT')).map(row=>{
    const close=Number(row.lastPrice),open=Number(row.openPrice);
    return {tradeDate:new Date().toISOString().slice(0,10),symbol:row.symbol,base:row.symbol.slice(0,-4),open,close,changePct:open>0?(close-open)/open*100:Number(row.priceChangePercent),quoteVolume:Number(row.quoteVolume),volumeRank:0,source:'Binance'};
   }));
  }catch(error){lastError=error}
 }
 throw lastError instanceof Error?lastError:new Error('Binance market data unavailable');
}
async function loadLiveMovers():Promise<CryptoMover[]>{
 const providers=[['OKX',loadOkx],['Bybit',loadBybit],['Binance',loadBinance]] as const;
 const failures:string[]=[];
 for(const [name,load] of providers){
  try{return await load()}catch(error){failures.push(`${name}: ${error instanceof Error?error.message:'unavailable'}`)}
 }
 throw new Error(`All crypto market-data providers failed. ${failures.join(' | ')}`);
}
async function loadSevenDayHistory():Promise<CryptoMover[]>{
 const hosts=['https://data-api.binance.vision','https://api.binance.com','https://api1.binance.com'];
 let tickers:BinanceTicker[]|null=null;
 let host=hosts[0];
 let lastError:unknown=null;
 for(const candidate of hosts){
  try{
   const result=await proxyJson<BinanceTicker[]>(`${candidate}/api/v3/ticker/24hr`);
   if(!Array.isArray(result))throw new Error('Unexpected Binance ticker response');
   tickers=result;host=candidate;break;
  }catch(error){lastError=error}
 }
 if(!tickers)throw lastError instanceof Error?lastError:new Error('Seven-day Binance history is unavailable');
 const symbols=tickers.filter(row=>row.symbol.endsWith('USDT')&&Number(row.quoteVolume)>0)
  .sort((a,b)=>Number(b.quoteVolume)-Number(a.quoteVolume)).slice(0,100);
 const rows:CryptoMover[]=[];
 const concurrency=6;
 for(let offset=0;offset<symbols.length;offset+=concurrency){
  const batch=symbols.slice(offset,offset+concurrency);
  const results=await Promise.allSettled(batch.map(async ticker=>{
   const candles=await proxyJson<BinanceKline[]>(`${host}/api/v3/klines?symbol=${ticker.symbol}&interval=1d&limit=8`);
   if(!Array.isArray(candles))return [];
   return candles.map(candle=>{
    const open=Number(candle[1]),close=Number(candle[4]),quoteVolume=Number(candle[7]);
    return {tradeDate:new Date(Number(candle[0])).toISOString().slice(0,10),symbol:ticker.symbol,base:ticker.symbol.slice(0,-4),open,close,changePct:open>0?(close-open)/open*100:0,quoteVolume,volumeRank:0,source:'Binance 1D candles'};
   }).filter(row=>row.open>0&&row.close>0&&row.quoteVolume>0&&row.tradeDate<new Date().toISOString().slice(0,10));
  }));
  for(const result of results)if(result.status==='fulfilled')rows.push(...result.value);
 }
 const grouped=new Map<string,CryptoMover[]>();
 for(const row of rows){const group=grouped.get(row.tradeDate)??[];group.push(row);grouped.set(row.tradeDate,group)}
 const dates=[...grouped.keys()].sort().slice(-7);
 // Keep rankings useful during partial provider outages. Require at least two
 // completed daily snapshots so the comparison is real, and expose coverage
 // in the Crypto page rather than rejecting all available history.
 if(dates.length<2)throw new Error(`Only ${dates.length} complete daily snapshot(s) were returned; at least two are required for a comparison.`);
 return dates.flatMap(date=>{
  const day=grouped.get(date)??[];
  day.sort((a,b)=>b.quoteVolume-a.quoteVolume);
  day.forEach((row,index)=>{row.volumeRank=index+1});
  return day;
 });
}
export function formatUsd(value:number):string{const digits=value>=1000?2:value>=1?4:6;return `$${value.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})}`}
export function formatCompactUsd(value:number):string{return `$${new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(value)}`}
export function formatChange(value:number):string{return `${value>=0?'+':''}${value.toFixed(2)}%`}
export async function fetchCryptoMovers(forceRefresh=false):Promise<CryptoMover[]>{
 if(!forceRefresh&&historyCache&&historyCache.expiresAt>Date.now())return historyCache.value;
 if(historyPending)return historyPending;
 historyPending=loadSevenDayHistory().then(value=>{historyCache={value,expiresAt:Date.now()+15*60_000};return value}).finally(()=>{historyPending=null});
 return historyPending;
}
export async function fetchCurrentDayCryptoMovers(forceRefresh=false):Promise<{movers:CryptoMover[];updatedAt:string}>{
 if(!forceRefresh&&liveCache&&liveCache.expiresAt>Date.now())return {movers:liveCache.value,updatedAt:new Date().toISOString()};
 if(livePending)return {movers:await livePending,updatedAt:new Date().toISOString()};
 livePending=loadLiveMovers().then(value=>{liveCache={value,expiresAt:Date.now()+30_000};return value}).finally(()=>{livePending=null});
 const movers=await livePending;
 return {movers,updatedAt:new Date().toISOString()};
}
