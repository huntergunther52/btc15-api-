export const UNIVERSE_RULES=Object.freeze({
  scanEveryMs:15000,
  persistEveryMs:60000,
  budgetDollars:10,
  minSeconds:15,
  maxSeconds:480,
  minHistoryMs:20000,
  maxHistoryMs:60000,
  maxSpread:.02,
  minQuoteRise:.005,
  minMomentumScore:.85,
  takeProfitMove:.05,
  stopMove:.03,
  maxHoldMs:90000,
  minPromotionTrades:30,
  maxPromotionDrawdown:10,
  strategyId:'universal-quote-momentum-v1'
});

const finite=x=>Number.isFinite(Number(x));
const num=x=>finite(x)?Number(x):null;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const closeAt=m=>Date.parse(m?.close_time||m?.expiration_time||m?.expected_expiration_time||0);
const price=(d,c)=>{const x=d??c;if(x==null||x==='')return null;const n=Number(x);return Number.isFinite(n)?(d!=null?n:n/100):null};
export function normalizeUniverseMarket(m){return{...m,close_time:m.close_time||m.expiration_time||m.expected_expiration_time,yes_bid:price(m.yes_bid_dollars,m.yes_bid),yes_ask:price(m.yes_ask_dollars,m.yes_ask),no_bid:price(m.no_bid_dollars,m.no_bid),no_ask:price(m.no_ask_dollars,m.no_ask)}}
export function isFifteenMinuteMarket(m){const text=[m?.series_ticker,m?.ticker,m?.title,m?.subtitle,m?.event_ticker].filter(Boolean).join(' ');return /15M(?:\b|-)|15[ -]?min(?:ute)?s?\b/i.test(text)}
export function seriesKey(m){return String(m?.series_ticker||m?.ticker||'').split('-')[0]}
export function seriesLabel(m){return String(m?.series_title||m?.title||m?.subtitle||seriesKey(m)).replace(/\s+(?:above or below|up or down).*$/i,'').trim()||seriesKey(m)}

export function estimatedFee(priceDollars,count,action){if(!finite(priceDollars)||priceDollars<0||priceDollars>1||count<=0)return null;const fee=Math.ceil((.07*count*priceDollars*(1-priceDollars)-1e-10)*1e6)/1e6,revenue=(action==='buy'?-1:1)*count*priceDollars,change=Math.floor((revenue-fee+1e-10)*1e4)/1e4;return Math.max(0,revenue-change)}
export function sizeForPaper(entry,budget=UNIVERSE_RULES.budgetDollars){if(!(entry>0&&entry<1)||!(budget>0))return 0;let n=Math.floor(budget/entry);while(n>0&&n*entry+estimatedFee(entry,n,'buy')>budget+1e-9)n--;return n}
export function tradeAccounting(entry,exit,count){if(!finite(entry)||!finite(exit)||count<=0)return null;const entryFee=estimatedFee(entry,count,'buy'),exitFee=estimatedFee(exit,count,'sell'),cost=count*entry+entryFee,gross=count*(exit-entry),net=gross-entryFee-exitFee;return{entryFee,exitFee,cost,grossPnlDollars:gross,netPnlDollars:net}}

export function quoteSignal(rows,m,now=Date.now(),rules=UNIVERSE_RULES){
  const remaining=(closeAt(m)-now)/1000;if(!finite(remaining)||remaining<rules.minSeconds||remaining>rules.maxSeconds)return null;
  const history=(rows||[]).filter(r=>r.ticker===m.ticker&&now-r.at>=0&&now-r.at<=90000),last=history.at(-1),first=history.find(r=>now-r.at>=rules.minHistoryMs&&now-r.at<=rules.maxHistoryMs);
  if(!first||!last||history.length<3||now-last.at>10000)return null;
  const candidates=[];
  for(const side of ['yes','no']){
    const bid=m[side+'_bid'],ask=m[side+'_ask'],bidChange=bid-first[side+'_bid'],askChange=ask-first[side+'_ask'],spread=ask-bid;
    if(![bid,ask,bidChange,askChange,spread].every(Number.isFinite)||ask<=.04||ask>=.96||spread<0||spread>rules.maxSpread||bidChange<rules.minQuoteRise-1e-9||askChange<rules.minQuoteRise-1e-9)continue;
    const opposing=side==='yes'?'no':'yes',opposingFall=Math.max(0,first[opposing+'_bid']-m[opposing+'_bid'])+Math.max(0,first[opposing+'_ask']-m[opposing+'_ask']);
    const score=clamp(.75+Math.min(.20,(bidChange+askChange)*5)+Math.min(.04,(rules.maxSpread-spread)*2)+Math.min(.04,opposingFall*2),0,.99);
    if(score>=rules.minMomentumScore)candidates.push({side:side.toUpperCase(),entry:ask,bid,spread,bidChange,askChange,momentumScore:score,timeLeft:remaining});
  }
  return candidates.sort((a,b)=>b.momentumScore-a.momentumScore||a.spread-b.spread)[0]||null;
}

function emptyState(now){return{schemaVersion:1,strategyId:UNIVERSE_RULES.strategyId,paperOnly:true,startedAt:now,updatedAt:null,lastScanAt:null,lastSavedAt:null,series:{},error:null}}
function emptySeries(key,label){return{key,label,marketCount:0,seenMarkets:[],quotes:[],open:null,trades:[],unresolved:[],lastMarket:null,lastSignal:null}}
function quoteRow(m,now){return{ticker:m.ticker,at:now,yes_bid:m.yes_bid,yes_ask:m.yes_ask,no_bid:m.no_bid,no_ask:m.no_ask}}
function validQuote(r){return r&&finite(r.at)&&['yes_bid','yes_ask','no_bid','no_ask'].every(k=>finite(r[k])&&r[k]>0&&r[k]<1)}
function drawdown(trades,key='netPnlDollars'){let total=0,peak=0,max=0;for(const t of trades){total+=Number(t[key])||0;peak=Math.max(peak,total);max=Math.max(max,peak-total)}return max}
export function seriesStats(s){
  const t=s.trades||[],net=t.reduce((a,x)=>a+(x.netPnlDollars||0),0),netWorse=t.reduce((a,x)=>a+(x.netPnlDollars1cWorse||0),0),wins=t.filter(x=>x.netPnlDollars>1e-9).length,losses=t.filter(x=>x.netPnlDollars< -1e-9).length,gain=t.filter(x=>x.netPnlDollars>0).reduce((a,x)=>a+x.netPnlDollars,0),loss=-t.filter(x=>x.netPnlDollars<0).reduce((a,x)=>a+x.netPnlDollars,0),maxDrawdown=drawdown(t),unresolved=(s.unresolved||[]).length;
  const ready=t.length>=UNIVERSE_RULES.minPromotionTrades&&net>0&&netWorse>0&&unresolved===0&&maxDrawdown<=UNIVERSE_RULES.maxPromotionDrawdown&&(!loss||gain/loss>=1.1);
  return{series:s.key,label:s.label,markets:s.marketCount||0,closedTrades:t.length,wins,losses,winRate:t.length?wins/t.length:null,netDollars:net,netDollars1cWorse:netWorse,maxDrawdownDollars:maxDrawdown,unresolvedExits:unresolved,profitFactor:loss?gain/loss:(gain?null:0),open:s.open||null,readyForCloserTesting:ready,lastMarket:s.lastMarket||null,lastSignal:s.lastSignal||null};
}

export function updateUniverse(previous,rawMarkets,now=Date.now(),rules=UNIVERSE_RULES){
  const state=previous||emptyState(now),all=(rawMarkets||[]).filter(isFifteenMinuteMarket).map(normalizeUniverseMarket).filter(m=>m.ticker&&closeAt(m)>now),bySeries=new Map();
  for(const m of all){const key=seriesKey(m);if(!key)continue;const prior=bySeries.get(key);if(!prior||closeAt(m)<closeAt(prior))bySeries.set(key,m)}
  let eventChanged=false;
  for(const [key,m] of bySeries){
    const s=state.series[key]||=emptySeries(key,seriesLabel(m));let exitedThisTick=false;s.label=seriesLabel(m);s.lastMarket={ticker:m.ticker,closeTime:m.close_time,yesBid:m.yes_bid,yesAsk:m.yes_ask,noBid:m.no_bid,noAsk:m.no_ask};
    if(!s.seenMarkets.includes(m.ticker)){s.seenMarkets.push(m.ticker);s.seenMarkets=s.seenMarkets.slice(-500);s.marketCount=s.seenMarkets.length}
    if(s.open){const o=s.open,bid=o.side==='YES'?m.yes_bid:m.no_bid,age=now-o.openedAt;let reason=null,exit=null;if(o.ticker!==m.ticker){reason='ROLLOVER';exit=null}else if(finite(bid)&&bid>=o.takeProfit){reason='TAKE_PROFIT';exit=bid}else if(finite(bid)&&bid<=o.stop){reason='STOP';exit=bid}else if(age>=rules.maxHoldMs){reason='TIMEOUT';exit=finite(bid)?bid:null}
      if(reason){if(!finite(exit)){s.unresolved.push({...o,exitReason:reason,unresolvedAt:now});s.unresolved=s.unresolved.slice(-100)}else{const actual=tradeAccounting(o.entry,exit,o.contracts),worse=tradeAccounting(o.entry,Math.max(.01,exit-.01),o.contracts);s.trades.push({...o,status:'CLOSED',exit,exitReason:reason,closedAt:now,...actual,netPnlDollars1cWorse:worse.netPnlDollars});s.trades=s.trades.slice(-250)}s.open=null;exitedThisTick=true;eventChanged=true}}
    s.quotes=(s.quotes||[]).filter(r=>r.ticker===m.ticker&&now-r.at<=90000);const row=quoteRow(m,now);if(validQuote(row)&&(!s.quotes.length||now-s.quotes.at(-1).at>=5000))s.quotes.push(row);s.quotes=s.quotes.slice(-20);
    if(!s.open&&!exitedThisTick){const signal=quoteSignal(s.quotes,m,now,rules);s.lastSignal=signal?{...signal,at:now,ticker:m.ticker}:null;if(signal){const contracts=sizeForPaper(signal.entry,rules.budgetDollars);if(contracts){s.open={ticker:m.ticker,side:signal.side,entry:signal.entry,contracts,entryFee:estimatedFee(signal.entry,contracts,'buy'),takeProfit:clamp(signal.entry+rules.takeProfitMove,.01,.99),stop:clamp(signal.entry-rules.stopMove,.01,.99),openedAt:now,closeAt:closeAt(m),momentumScore:signal.momentumScore,status:'OPEN'};eventChanged=true}}}
  }
  state.updatedAt=now;state.lastScanAt=now;state.error=null;return{state,eventChanged,activeSeries:bySeries.size};
}

export function universeReport(state){const rows=Object.values(state?.series||{}).map(seriesStats).sort((a,b)=>(b.readyForCloserTesting-a.readyForCloserTesting)||(b.netDollars1cWorse-a.netDollars1cWorse));return{ok:true,schemaVersion:1,paperOnly:true,strategyId:UNIVERSE_RULES.strategyId,assumptions:'$10 paper budget; top ask entry and top bid exit; estimated taker fees; 1-cent worse exit sensitivity; no depth or fill simulation',startedAt:state?.startedAt||null,updatedAt:state?.updatedAt||null,lastScanAt:state?.lastScanAt||null,error:state?.error||null,seriesCount:rows.length,rows};}

export class PaperUniverse{
  constructor(storage,fetcher=(...args)=>fetch(...args),clock=Date.now){this.storage=storage;this.fetcher=fetcher;this.clock=clock}
  async load(){if(!this.data)this.data=(await this.storage.get('paperUniverse:v1'))||emptyState(this.clock());return this.data}
  async tick(){const state=await this.load(),now=this.clock();if(state.lastScanAt&&now-state.lastScanAt<UNIVERSE_RULES.scanEveryMs)return universeReport(state);const prior=this.queue||Promise.resolve();const run=prior.catch(()=>{}).then(async()=>{try{const minClose=Math.floor(now/1000),maxClose=Math.ceil(now/1000)+UNIVERSE_RULES.maxSeconds,url='https://api.elections.kalshi.com/trade-api/v2/markets?status=open&limit=1000&min_close_ts='+minClose+'&max_close_ts='+maxClose;const r=await this.fetcher(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Kalshi market discovery unavailable (HTTP '+r.status+')');const d=await r.json(),result=updateUniverse(this.data,d.markets,now);this.data=result.state;if(result.eventChanged||!this.data.lastSavedAt||now-this.data.lastSavedAt>=UNIVERSE_RULES.persistEveryMs){this.data.lastSavedAt=now;await this.storage.put('paperUniverse:v1',this.data)}return universeReport(this.data)}catch(e){this.data.error={at:now,message:/HTTP \d+/.test(String(e.message))?String(e.message):'Market discovery temporarily unavailable'};return universeReport(this.data)}});this.queue=run;return run}
  async report(){return universeReport(await this.load())}
}
