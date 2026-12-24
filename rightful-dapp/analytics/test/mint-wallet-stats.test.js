'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {createMintWalletStats, parse, extend} = require('../mint-wallet-stats');
const seed = require('../rtfl_mint_seed.json');
const token=seed.token, base=seed.block_number, now=Date.now(), endpoint='https://example.com';
const tag=n=>'0x'+BigInt(n).toString(16);
const padded=n=>'0x'+BigInt(n).toString(16).padStart(64,'0');
const forkHash='0xcd4d2568e9cba6725329e8cf6d96217ace7acb03d71d9b519c8b2560bb6bb781';
const hash=n=>n===316002?forkHash:n===base?seed.block_hash:padded(n);
const zero='0x'+'0'.repeat(64);
const fromAddress=w=>'0x'+w.slice(2).padStart(64,'0');
const transfer='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const newWallet='0x'+'f'.repeat(40);
assert(!seed.wallets.includes(newWallet));
const initialSupply=BigInt(seed.minted_wei)-BigInt(seed.burned_wei);
function log(id,from,to,value,n=base+1){
  return {address:token,blockNumber:tag(n),blockHash:hash(n),transactionHash:padded(id),
    logIndex:tag(0),topics:[transfer,from,to],data:padded(value)};
}
const mintNew=log(1,zero,fromAddress(newWallet),10);
const logs=[mintNew,mintNew,log(2,zero,fromAddress(seed.wallets[0]),20),log(3,fromAddress(newWallet),zero,3)];
function rpcFactory({supply=initialSupply+27n, events=logs,wrongFork=false}={}){
 return async (method, params=[])=>{
  if(method==='eth_chainId')return tag(1404);
  if(method==='eth_getBlockByNumber'){
   let n=params[0]==='latest'?base+61:Number(BigInt(params[0]));
   return {number:tag(n),hash:wrongFork&&n===316002?padded(123):hash(n),timestamp:tag(Math.floor(now/1000))};
  }
  if(method==='eth_getLogs')return events;
  if(method==='eth_call')return tag(supply);
  throw Error('Unexpected RPC method '+method);
 };
}
function fakePool(){
 let row, writes=0, releases=0, locked=true;
 async function query(sql,params=[]){
  if(sql.includes('pg_try_advisory_lock'))return {rows:[{locked}]};
  if(sql.includes('pg_advisory_unlock'))return {rows:[{}]};
  if(sql.startsWith('SELECT checkpoint'))return {rows:row?[row]:[]};
  if(sql.startsWith('INSERT INTO rtfl_mint_checkpoint')){
   writes++; row={checkpoint:JSON.parse(params[0]),updated_at:new Date(now)};
   return {rows:[{updated_at:row.updated_at}]};
  }
  throw Error('Unexpected SQL '+sql);
 }
 return {query,connect:async()=>({query,release(){releases++;}}),
  get row(){return row;},get writes(){return writes;},get releases(){return releases;},set locked(v){locked=v;}};
}
const logger={warn(){}};
test('verified incremental scan deduplicates logs and repeat recipient, handles burns and persists',async()=>{
 const pool=fakePool();
 const stats=createMintWalletStats(pool,{endpoints:[endpoint],rpcFactory:()=>rpcFactory(),now:()=>now,logger});
 assert.equal(stats.snapshot().wallet_count,seed.wallets.length);
 await stats.refresh();
 assert.equal(stats.snapshot().wallet_count,seed.wallets.length+1);
 assert.equal(stats.snapshot().block_number,base+1);
 assert.equal(pool.row.checkpoint.mint_count,seed.mint_count+2);
 assert.equal(BigInt(pool.row.checkpoint.minted_wei),BigInt(seed.minted_wei)+30n);
 assert.equal(BigInt(pool.row.checkpoint.burned_wei),BigInt(seed.burned_wei)+3n);
 assert.equal(pool.writes,1); assert.equal(pool.releases,1);
 assert(!('wallets' in stats.snapshot()));
 const restarted=createMintWalletStats(pool,{endpoints:[],logger});
 await restarted.initialize();
 assert.equal(restarted.snapshot().wallet_count,seed.wallets.length+1);
});
test('supply mismatch does not publish or persist unverified count',async()=>{
 const pool=fakePool();
 const stats=createMintWalletStats(pool,{endpoints:[endpoint],rpcFactory:()=>rpcFactory({supply:initialSupply}),now:()=>now,logger});
 await stats.refresh();
 assert.equal(stats.snapshot().wallet_count,seed.wallets.length);
 assert.equal(pool.writes,0);assert.equal(pool.releases,1);
});
test('wrong fork fails over to second endpoint',async()=>{
 const pool=fakePool(); const calls=[];
 const stats=createMintWalletStats(pool,{endpoints:[endpoint,'https://fallback.example'],rpcFactory:url=>{
  calls.push(url);return rpcFactory({wrongFork:url===endpoint});
 },now:()=>now,logger});
 await stats.refresh();
 assert.equal(calls.length,2);assert.equal(stats.snapshot().wallet_count,seed.wallets.length+1);
});
test('rolling deployment lock skips RPC and avoids duplicate scan',async()=>{
 const pool=fakePool();pool.locked=false;
 const stats=createMintWalletStats(pool,{endpoints:[endpoint],rpcFactory:()=>{throw Error('Unexpected RPC');},logger});
 await stats.refresh();assert.equal(pool.writes,0);assert.equal(pool.releases,1);
});
test('conflicting duplicate log fails verification',async()=>{
 const bad={...mintNew,data:padded(999)};
 await assert.rejects(extend(rpcFactory({events:[mintNew,bad]}),parse(seed),base+1),/Conflicting/);
});
function settle(){return new Promise(resolve=>setImmediate(resolve));}
test('browser: +1 displayed immediately with no count API call on mint; next GET reconciles',async()=>{
 const fields=Object.fromEntries(['communityWallets','communityUnclaimed','communityNote','communityMinted'].map(id=>[id,{textContent:'Loading…',title:''}]));
 const events={},requests=[],timers=[];
 let serverCount=115, responseGate;
 const context={
  document:{getElementById:id=>fields[id]},
  window:{addEventListener:(event,fn)=>events[event]=fn},
  setInterval:fn=>{timers.push(fn);},
  AbortSignal,CONFIG:{token,chainId:1404,forkBlock:316002},
  ethers:{Contract:function(){this.totalSupply=async()=>initialSupply;}},
  withRpc:async work=>work({}),
  console:{warn(){}},
  fetch:async(url,options)=>{
   requests.push({url,options});
   if(responseGate)await responseGate;
   return {ok:true,json:async()=>({wallet_count:serverCount,block_number:base+1})};
  }
 };
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../html/community-stats.js'),'utf8'),context);
 await settle();
 assert.equal(fields.communityWallets.textContent,'115');
 const n=requests.length;
 events['rtfl-minted']();
 assert.equal(fields.communityWallets.textContent,'116');
 assert.equal(requests.length,n);
 events['rtfl-minted']();
 assert.equal(fields.communityWallets.textContent,'117');
 assert.equal(requests.length,n);
 // The authoritative value contains only one new unique wallet.
 serverCount=116;timers[0]();await settle();
 assert.equal(fields.communityWallets.textContent,'116');
 assert.equal(requests.length,n+1);
 assert.equal(requests[0].options.credentials,'omit');
 // A response begun before the next mint must not erase the instantaneous increment.
 let release;responseGate=new Promise(r=>release=r);
 timers[0]();events['rtfl-minted']();
 assert.equal(fields.communityWallets.textContent,'117');
 release();responseGate=null;await settle();
 assert.equal(fields.communityWallets.textContent,'117');
});
