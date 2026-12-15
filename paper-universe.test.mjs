import assert from 'node:assert/strict';
import {UNIVERSE_RULES,isFifteenMinuteMarket,quoteSignal,seriesStats,sizeForPaper,updateUniverse,universeReport} from './paper-universe.mjs';

const now=Date.parse('2026-12-14T20:00:00Z');
const market={ticker:'KXGOLD15M-26DEC141315-15',series_ticker:'KXGOLD15M',title:'Gold 15 min',close_time:new Date(now+300000).toISOString(),yes_bid_dollars:.57,yes_ask_dollars:.58,no_bid_dollars:.41,no_ask_dollars:.42};
assert.equal(isFifteenMinuteMarket(market),true);
assert.equal(isFifteenMinuteMarket({...market,ticker:'OTHER',series_ticker:'OTHER',title:'Gold daily'}),false);
assert.ok(sizeForPaper(.61,10)>0);
const rows=[
 {ticker:market.ticker,at:now-30000,yes_bid:.58,yes_ask:.59,no_bid:.40,no_ask:.41},
 {ticker:market.ticker,at:now-15000,yes_bid:.59,yes_ask:.60,no_bid:.39,no_ask:.40},
 {ticker:market.ticker,at:now,yes_bid:.60,yes_ask:.61,no_bid:.38,no_ask:.39}
];
const signal=quoteSignal(rows,{...market,yes_bid:.60,yes_ask:.61,no_bid:.38,no_ask:.39},now);
assert.equal(signal.side,'YES');assert.ok(signal.momentumScore>=UNIVERSE_RULES.minMomentumScore);
let {state}=updateUniverse(null,[market],now);assert.equal(universeReport(state).seriesCount,1);assert.equal(state.series.KXGOLD15M.open,null);
({state}=updateUniverse(state,[{...market,yes_bid_dollars:.59,yes_ask_dollars:.60,no_bid_dollars:.39,no_ask_dollars:.40}],now+10000));
({state}=updateUniverse(state,[{...market,yes_bid_dollars:.60,yes_ask_dollars:.61,no_bid_dollars:.38,no_ask_dollars:.39}],now+30000));
assert.equal(state.series.KXGOLD15M.open?.side,'YES');
({state}=updateUniverse(state,[{...market,yes_bid_dollars:.67,yes_ask_dollars:.68,no_bid_dollars:.31,no_ask_dollars:.32}],now+40000));
assert.equal(state.series.KXGOLD15M.trades.length,1);assert.equal(state.series.KXGOLD15M.open,null);
const stats=seriesStats(state.series.KXGOLD15M);assert.equal(stats.closedTrades,1);assert.ok(Number.isFinite(stats.netDollars1cWorse));assert.equal(stats.readyForCloserTesting,false);
console.log('paper universe tests passed');
