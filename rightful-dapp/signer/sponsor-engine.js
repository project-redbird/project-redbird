'use strict';

// One relayer, one outstanding nonce. Keep the exact signed transaction until
// the chain resolves it. Never sign a replacement or a second mint implicitly.
const CODES = Object.freeze({
 sponsor_disabled:[503,'Sponsored minting is disabled.'],
 sponsor_busy:[429,'Sponsor busy; try again shortly.'],
 sponsor_recovering:[503,'Sponsor is checking an earlier transaction. Refresh Rights and check transaction history before retrying or using self-paid minting.'],
 sponsor_pending_nonce:[503,'Sponsor has an outstanding wallet transaction. Try again shortly.'],
 sponsor_invalid_request:[400,'Invalid mint request.'],
 sponsor_invalid_deadline:[400,'Invalid or expired mint authorization. Refresh Rights and sign again.'],
 sponsor_insufficient_rights:[400,'Amount exceeds remaining Rights. Refresh Rights.'],
 sponsor_contract_revert:[400,'The mint authorization did not pass contract validation. Refresh Rights and sign again.'],
 sponsor_fee_limit:[503,'Network gas price or gas estimate exceeds the sponsor policy.'],
 sponsor_budget_exhausted:[503,'Sponsor session gas budget is exhausted.'],
 sponsor_insufficient_funds:[503,'Sponsor wallet does not have enough BDAG for gas.'],
 sponsor_network_mismatch:[503,'Sponsor network identity could not be verified.'],
 sponsor_rpc_failure:[503,'Sponsor RPC is temporarily unavailable. Try again shortly.'],
 sponsor_internal_error:[503,'Sponsor encountered an internal error.'],
 sponsor_broadcast_uncertain:[503,'Broadcast not confirmed. Check the transaction before trying again.'],
 sponsor_confirmation_pending:[503,'Transaction confirmation is pending. Check the transaction before trying again.'],
 sponsor_tx_reverted:[400,'Sponsored transaction reverted. Refresh Rights before retrying.'],
 sponsor_receipt_mismatch:[503,'Transaction receipt did not verify the requested mint. Check the transaction before retrying.'],
 sponsor_nonce_consumed:[503,'The relayer nonce was consumed but this mint could not be verified. Check Rights and transaction history.'],
 sponsor_authorization_expired:[503,'The unresolved authorization expired without a visible transaction. Refresh Rights and sign again.']
});

function createSponsor({chain,enabled,cap,budget,log=()=>{},now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),waitMs=45000,pollMs=3000,rebroadcastMs=20000,maxBroadcasts=2}){
 let spent=0n,busy=false,pending=null,lastError=null;
 const errCode=e=>{
  const code=String(e?.code||'');
  return /^[A-Z_]{1,40}$/.test(code)||/^-?\d{1,6}$/.test(code)?code:'unknown';
 };
 function write(event,code,stage,p=null,e=null){
  // Only structured, bounded diagnostics. Do not log private keys, signatures,
  // raw signed transactions, RPC URLs, mint payloads or raw provider messages.
  log({event,code,stage,...(p?{hash:p.hash,nonce:p.nonce,broadcasts:p.broadcasts}:{}),...(e?{rpcCode:errCode(e)}:{})});
 }
 function fail(code,stage,p=null,e=null){
  lastError={code,stage};
  write('sponsor_error',code,stage,p,e);
  const [status,error]=CODES[code];
  return {status,body:{ok:false,code,error,attempted:!!p,broadcast:!!p?.seen,hash:p?.hash||''}};
 }
 function success(p){
  return {status:200,body:{ok:true,hash:p.hash,amount:p.amount.toString(),attempted:true,broadcast:true}};
 }
 function finish(p,code,stage){
  if(pending!==p)throw Error('Unexpected pending state');
  pending=null;
  if(code==='confirmed'){write('sponsor_recovered_or_confirmed',code,stage,p);return success(p);}
  return fail(code,stage,p);
 }
 async function broadcast(p){
  p.broadcasts++;p.lastBroadcast=now();
  try{
   await chain.broadcast(p.raw,p.hash);
   p.seen=true;
   write('sponsor_broadcast','accepted','broadcast',p);
  }catch(e){
   // Missing/failed RPC response is not proof that a transaction was rejected.
   write('sponsor_recovery','sponsor_broadcast_uncertain','broadcast',p,e);
  }
 }
 async function reconcile(p){
  try{
   // Never release the nonce based on results from an unverified network.
   await chain.identity();
   const receipt=await chain.receipt(p.hash);
   if(receipt){
    p.seen=true;
    const verified=chain.verifyReceipt(receipt,p);
    if(verified==='confirmed'||verified==='sponsor_tx_reverted'||verified==='sponsor_receipt_mismatch'){
     if(verified==='sponsor_receipt_mismatch'){
      // A malformed/mismatching receipt alone is not proof of nonce consumption.
      const s=await chain.state();
      if(s.latest<=p.nonce)return null;
     }
     return finish(p,verified,'receipt');
    }
    return null;
   }
   const s=await chain.state();
   if(s.pending<s.latest)throw Error('Inconsistent pending nonce');
   if(s.latest>p.nonce){
    // The receipt can lag a newly consumed nonce (especially behind an RPC
    // aggregator). Give the exact hash extra time to become visible first.
    if(p.consumedAt===null){p.consumedAt=now();p.consumedBlock=s.block;return null;}
    if(now()-p.consumedAt>=10000&&s.block>p.consumedBlock)return finish(p,'sponsor_nonce_consumed','recovery');
    return null;
   }
   p.consumedAt=null;p.consumedBlock=null;
   const tx=await chain.transaction(p.hash);
   if(tx){p.seen=true;p.expiredBlock=null;return null;}
   if(s.latest!==p.nonce||s.pending!==p.nonce){p.expiredBlock=null;return null;}

   // If the authorization has expired ON CHAIN and the old hash is absent,
   // require two distinct observed heads before releasing an unused nonce.
   // Even if an old signed transaction appears late, the expired authorization
   // cannot mint. We keep its reserved gas budget conservatively.
   if(s.timestamp>p.deadline){
    if(p.expiredBlock===null){p.expiredBlock=s.block;return null;}
    if(s.block>p.expiredBlock)return finish(p,'sponsor_authorization_expired','recovery');
    return null;
   }
   p.expiredBlock=null;
   if(enabled()&&p.broadcasts<maxBroadcasts&&now()-p.lastBroadcast>=rebroadcastMs){
    // A rebroadcast is byte-for-byte the original signed transaction, never a
    // new nonce, gas price, signature, recipient or authorization.
    await broadcast(p);
   }
  }catch(e){write('sponsor_recovery','sponsor_rpc_failure','recovery',p,e);}
  return null;
 }
 async function tick(){
  if(busy||!pending)return null;
  busy=true;try{return await reconcile(pending);}finally{busy=false;}
 }
 async function mint(body){
  if(!enabled())return fail('sponsor_disabled','admission');
  if(busy)return fail('sponsor_busy','admission');
  if(pending)return fail('sponsor_recovering','admission');
  busy=true;let stage='validation';
  try{
   const {wallet:w,amount,deadline,signature}=body||{};
   if(!chain.isAddress(w)||typeof amount!=='string'||!/^\d{1,30}$/.test(amount)||typeof deadline!=='string'||!/^\d{1,12}$/.test(deadline)||typeof signature!=='string'||!/^0x(?:[a-fA-F0-9]{2}){1,4096}$/.test(signature))return fail('sponsor_invalid_request',stage);
   const a=BigInt(amount),d=BigInt(deadline),n=BigInt(Math.floor(now()/1000));
   if(a<=0n)return fail('sponsor_invalid_request',stage);
   if(d<n||d>n+600n)return fail('sponsor_invalid_deadline',stage);
   stage='identity';
   await chain.identity();
   stage='rights';
   if(a>await chain.remaining(w))return fail('sponsor_insufficient_rights',stage);
   stage='contract_validation';
   await chain.simulate(w,a,d,signature);
   const gas=(await chain.estimate(w,a,d,signature))*125n/100n;
   stage='gas_policy';
   const price=await chain.gasPrice();
   if(!price||price>cap||gas>500000n)return fail('sponsor_fee_limit',stage);
   const cost=gas*price;
   if(spent+cost>budget)return fail('sponsor_budget_exhausted',stage);
   if(await chain.balance()<cost)return fail('sponsor_insufficient_funds',stage);
   stage='nonce';
   const s=await chain.state();
   if(s.pending!==s.latest)return fail('sponsor_pending_nonce',stage);
   if(s.timestamp>=d||BigInt(Math.floor(now()/1000))>=d)return fail('sponsor_invalid_deadline',stage);
   stage='sign';
   const signed=await chain.sign(w,a,d,signature,gas,price,s.latest);
   // Hash is known BEFORE attempting any network submission. A lost response
   // no longer loses our ability to reconcile that exact transaction.
   const p={hash:signed.hash,raw:signed.raw,nonce:s.latest,wallet:w,amount:a,deadline:d,seen:false,broadcasts:0,lastBroadcast:0,expiredBlock:null,consumedAt:null,consumedBlock:null};
   pending=p;spent+=cost;
   stage='broadcast';
   await broadcast(p);
   const until=now()+waitMs;
   while(true){
    const settled=await reconcile(p);
    if(settled)return settled;
    if(now()>=until)break;
    await sleep(Math.min(pollMs,Math.max(0,until-now())));
   }
   return fail(p.seen?'sponsor_confirmation_pending':'sponsor_broadcast_uncertain','confirmation',p);
  }catch(e){
   if(pending)return fail(pending.seen?'sponsor_confirmation_pending':'sponsor_broadcast_uncertain',stage,pending,e);
   if(e?.code==='NETWORK_IDENTITY_MISMATCH')return fail('sponsor_network_mismatch',stage,null,e);
   if(e?.code==='CALL_EXCEPTION'&&stage==='contract_validation')return fail('sponsor_contract_revert',stage,null,e);
   if(e?.code==='INSUFFICIENT_FUNDS')return fail('sponsor_insufficient_funds',stage,null,e);
   return fail(stage==='sign'?'sponsor_internal_error':'sponsor_rpc_failure',stage,null,e);
  }finally{busy=false;}
 }
 return {mint,tick,status:()=>({ok:enabled()&&!pending,state:!enabled()?'disabled':pending?'recovering':busy?'busy':'ready',code:!enabled()?'sponsor_disabled':pending?'sponsor_recovering':busy?'sponsor_busy':'ready',busy,recovering:!!pending,spent:spent.toString(),budget:budget.toString(),pendingHash:pending?.hash||null,pendingNonce:pending?.nonce??null,lastError})};
}
module.exports={createSponsor,CODES};
