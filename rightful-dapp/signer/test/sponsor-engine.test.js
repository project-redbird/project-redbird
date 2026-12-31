'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test'),{createSponsor,CODES}=require('../sponsor-engine');
const W='0x'+'1'.repeat(40),H='0x'+'a'.repeat(64),RAW='0xdeadbeef',SIG='0x'+'12'.repeat(65);
const err=code=>Object.assign(Error('do-not-log-secret'),{code});
function fixture(overrides={},settings={}){
 const f={clock:1000000,head:{latest:8,pending:8,block:100n,timestamp:1000n},receipt:null,tx:null,logs:[],sends:[],signs:0,enabled:true,identityError:null,broadcastError:null,remaining:100n,balance:1000000000n,gas:1000n,price:10n,simulateError:null};
 const chain={
  identity:async()=>{if(f.identityError)throw f.identityError;},isAddress:w=>w===W,
  remaining:async()=>f.remaining,simulate:async()=>{if(f.simulateError)throw f.simulateError;},
  estimate:async()=>f.gas,gasPrice:async()=>f.price,balance:async()=>f.balance,
  state:async()=>({...f.head}),sign:async(w,a,d,sig,g,p,n)=>{f.signs++;assert.equal(n,f.head.latest);return {raw:RAW,hash:H};},
  broadcast:async(raw,hash)=>{f.sends.push({raw,hash});if(f.broadcastError)throw f.broadcastError;},
  receipt:async()=>f.receipt,transaction:async()=>f.tx,
  verifyReceipt:receipt=>receipt.result,...overrides
 };
 f.s=createSponsor({chain,enabled:()=>f.enabled,cap:100n,budget:1000000n,now:()=>f.clock,waitMs:0,log:entry=>f.logs.push(entry),...settings});
 f.request={wallet:W,amount:'10',deadline:'1300',signature:SIG};
 f.mint=body=>f.s.mint(body||f.request);
 return f;
}
test('normal verified success and next nonce available',async()=>{
 const f=fixture();f.receipt={result:'confirmed'};
 const r=await f.mint();assert.equal(r.body.ok,true);assert.equal(r.body.hash,H);assert.equal(r.body.broadcast,true);assert.equal(f.s.status().state,'ready');
 assert.equal(f.sends.length,1);
 f.head.latest=9;f.head.pending=9;assert.equal((await f.mint()).body.ok,true);assert.equal(f.signs,2);
});
test('lost broadcast response recovers confirmed receipt without restarting or signing again',async()=>{
 const f=fixture();f.broadcastError=err('TIMEOUT');
 const r=await f.mint();assert.equal(r.body.code,'sponsor_broadcast_uncertain');assert.equal(r.body.hash,H);assert.equal(r.body.broadcast,false);assert.equal(f.s.status().ok,false);
 const blocked=await f.mint();assert.equal(blocked.body.code,'sponsor_recovering');assert.equal(blocked.body.attempted,false);assert.equal(blocked.body.hash,'');
 f.receipt={result:'confirmed'};
 assert.equal((await f.s.tick()).body.ok,true);assert.equal(f.s.status().ok,true);assert.equal(f.signs,1);
 assert(!JSON.stringify(f.logs).includes(SIG));assert(!JSON.stringify(f.logs).includes(RAW));assert(!JSON.stringify(f.logs).includes('do-not-log-secret'));
});
test('timeout after accepted broadcast resumes when late receipt appears',async()=>{
 const f=fixture();const r=await f.mint();assert.equal(r.body.code,'sponsor_confirmation_pending');assert.equal(r.body.broadcast,true);
 f.tx={hash:H};f.head.pending=9;f.clock+=50000;assert.equal(await f.s.tick(),null);assert.equal(f.sends.length,1);
 f.receipt={result:'confirmed'};assert.equal((await f.s.tick()).body.ok,true);assert.equal(f.s.status().state,'ready');
});
test('retry is identical signed bytes, only once more, never a new signed mint',async()=>{
 const f=fixture();f.broadcastError=err('NETWORK_ERROR');await f.mint();
 f.clock+=20001;await f.s.tick();f.clock+=20001;await f.s.tick();
 assert.equal(f.signs,1);assert.deepEqual(f.sends,[{raw:RAW,hash:H},{raw:RAW,hash:H}]);assert.equal(f.s.status().state,'recovering');
});
test('network mismatch or RPC failure never frees pending authorization',async()=>{
 const f=fixture();await f.mint();f.identityError=err('NETWORK_IDENTITY_MISMATCH');f.receipt={result:'confirmed'};assert.equal(await f.s.tick(),null);assert.equal(f.s.status().state,'recovering');f.identityError=null;assert.equal((await f.s.tick()).body.ok,true);
});
test('confirmed revert reports explicit code and releases relayer',async()=>{
 const f=fixture();f.receipt={result:'sponsor_tx_reverted'};const r=await f.mint();assert.equal(r.body.code,'sponsor_tx_reverted');assert.equal(r.body.broadcast,true);assert.equal(f.s.status().state,'ready');
});
test('missing mint event does not report success and waits for consumed nonce',async()=>{
 const f=fixture();f.receipt={result:'sponsor_receipt_mismatch'};assert.equal((await f.mint()).body.code,'sponsor_confirmation_pending');assert.equal(f.s.status().state,'recovering');
 f.head.latest=f.head.pending=9;const r=await f.s.tick();assert.equal(r.body.code,'sponsor_receipt_mismatch');assert.equal(r.body.ok,false);assert.equal(f.s.status().state,'ready');
});
test('consumed nonce with no receipt releases cautiously but never reports success',async()=>{
 const f=fixture();await f.mint();f.head.latest=f.head.pending=9;assert.equal(await f.s.tick(),null);f.clock+=10001;f.head.block++;const r=await f.s.tick();assert.equal(r.body.code,'sponsor_nonce_consumed');assert.equal(r.body.ok,false);assert.equal(f.s.status().state,'ready');
});
test('receipt that lags a consumed nonce can still be verified',async()=>{
 const f=fixture();await f.mint();f.head.latest=f.head.pending=9;await f.s.tick();assert.equal(f.s.status().state,'recovering');
 f.receipt={result:'confirmed'};assert.equal((await f.s.tick()).body.ok,true);assert.equal(f.s.status().state,'ready');
});
test('absent hash released only after authorization expires on two distinct heads and nonce is unused',async()=>{
 const f=fixture();f.broadcastError=err('TIMEOUT');await f.mint();
 f.clock+=400000;await f.s.tick();assert.equal(f.s.status().state,'recovering');
 f.head.timestamp=1301n;f.head.block=101n;await f.s.tick();await f.s.tick();assert.equal(f.s.status().state,'recovering');
 f.head.block=102n;const r=await f.s.tick();assert.equal(r.body.code,'sponsor_authorization_expired');assert.equal(f.s.status().state,'ready');
});
test('expired authorization still visible as pending remains protected',async()=>{
 const f=fixture();await f.mint();f.head.timestamp=1301n;f.head.pending=9;f.tx={hash:H};for(let i=0;i<4;i++){f.head.block++;await f.s.tick();}assert.equal(f.s.status().state,'recovering');assert.equal(f.signs,1);
});
test('startup outstanding nonce prevents signing new mint',async()=>{
 const f=fixture();f.head.pending=9;const r=await f.mint();assert.equal(r.body.code,'sponsor_pending_nonce');assert.equal(r.body.attempted,false);assert.equal(f.signs,0);
});
test('admission errors produce specific codes and no broadcasts',async()=>{
 const cases=[
  ['enabled',false,'sponsor_disabled'],['remaining',5n,'sponsor_insufficient_rights'],['price',101n,'sponsor_fee_limit'],['balance',0n,'sponsor_insufficient_funds'],['simulateError',err('CALL_EXCEPTION'),'sponsor_contract_revert'],['identityError',err('NETWORK_IDENTITY_MISMATCH'),'sponsor_network_mismatch'],['identityError',err('TIMEOUT'),'sponsor_rpc_failure']
 ];
 for(const [key,value,code] of cases){const f=fixture();f[key]=value;const r=await f.mint();assert.equal(r.body.code,code);assert.equal(r.body.attempted,false);assert.equal(f.sends.length,0);assert(CODES[code]);}
 const f=fixture({}, {budget:10n});assert.equal((await f.mint()).body.code,'sponsor_budget_exhausted');
 assert.equal((await f.mint({...f.request,signature:'bad'})).body.code,'sponsor_invalid_request');
 assert.equal((await f.mint({...f.request,deadline:'999'})).body.code,'sponsor_invalid_deadline');
 assert.equal(f.signs,0);
});
test('concurrent request cannot sign another transaction',async()=>{
 let release;const hold=new Promise(r=>release=r);const f=fixture({identity:()=>hold});
 const one=f.mint();const two=await f.mint();assert.equal(two.body.code,'sponsor_busy');release();await one;assert.equal(f.signs,1);
});
