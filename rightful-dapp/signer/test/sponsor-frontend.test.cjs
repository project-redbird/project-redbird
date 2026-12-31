const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const p=require('node:path').resolve(__dirname,'../..')+'/';
const src=fs.readFileSync(p+'html/app.js','utf8');
const helper=src.slice(src.indexOf('async function awaitWalletApproval'),src.indexOf('async function connect(useWC)'));
const handler=helper+src.slice(src.indexOf('// Mint diagnostics:'));
const mintFunctions=src.slice(src.indexOf('function selectedMintAmount'),src.indexOf("async function lookup"));
const H='0x'+'a'.repeat(64), MINTER='0x'+'b'.repeat(40);
async function run(opts={}){
 const events=[],elements={},active=new Set(),walletCalls=[],communityCalls=[]; let account='wallet',sponsorCalls=0;
 const $=id=>elements[id]??=( {value:'10',checked:false,disabled:false,childNodes:[],classList:{add(name){if(name==='wallet-approval-pending')active.add(id)},remove(name){if(name==='wallet-approval-pending')active.delete(id)}},setAttribute(){},removeAttribute(){},replaceChildren(){},append(){}} );
 $('mintAll').checked=true; $('sponsored').checked=opts.sponsored!==false;
 const err=code=>Object.assign(Error('mock error '+code),{code});
 const raw={request:async({method,params})=>{
  walletCalls.push(method);
  if(method==='eth_accounts')return [account];
  if(method==='eth_signTypedData_v4'){
   assert(active.has('mintReminder'));assert.equal(params[0],'wallet');
   const payload=JSON.parse(params[1]);assert.equal(payload.domain.chainId,1404);assert.equal(payload.domain.verifyingContract,MINTER);
   assert.equal(payload.message.wallet,'wallet');assert.equal(payload.message.amount,'10');assert.equal(payload.message.nonce,'0');
   if(opts.signError)throw err(opts.signError);if(opts.accountChanged)account='different';return 'signature-secret';
  }
  throw Error('Wallet blockchain RPC unavailable: '+method);
 }};
 const signer={};
 const receipt={status:opts.receiptStatus??1,to:MINTER};
 class Provider{constructor(kind){this.kind=kind; if(kind===raw)assert(opts.sponsored===false,'Sponsored creates no BrowserProvider');}async getBlockNumber(){return 123}async getSigner(){return signer}async getTransactionReceipt(){return opts.noReceipt?null:receipt}async getFeeData(){return {gasPrice:1n}}async getBalance(){return opts.noGas?0n:100n}}
 const claim=async()=>{assert(active.has('mintReminder'));if(opts.sendError)throw err(opts.sendError);return {hash:H,wait:async()=>{assert(!active.has('mintReminder'));if(opts.waitError)throw err(opts.waitError);return opts.noReceipt?null:receipt}}};
 claim.staticCall=async()=>{};claim.estimateGas=async()=>1n;
 const contracts={token:{symbol:async()=>'RTFL',decimals:async()=>18,mintingLocked:async()=>true},registry:{registryLocked:async()=>true,getRights:async()=>10n},provisional:{registryLocked:async()=>true},[MINTER]:{getMintedRights:async()=>10n-(opts.liveRemaining??10n),getRemainingRights:async()=>opts.liveRemaining??10n,nonces:async()=>0n,claim}};
 const context={$,busy:!!opts.busy,mintInProgress:false,mintRemaining:opts.localRemaining??10n,walletProvider:opts.disconnected?null:raw,connected:opts.disconnected?'':'wallet',lastWallet:'wallet',wc:!!opts.wc,connectionGeneration:0,crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111'},window:{RTFLAnalytics:{track:(event,_,detail)=>events.push({event,...detail})},dispatchEvent(){}},Event:class {},mintTransactionStatus(){},link(){},fmt:String,fmtSummary:String,msg:e=>e.message,identity:async()=>{assert(opts.sponsored===false,'Sponsored must not test wallet fork');if(opts.wrongChain)throw Error('Wrong chain ID')},withRpc:async work=>{communityCalls.push('verified-community');if(opts.communityDown)throw Error('RPC unavailable');return work(new Provider('community'));},lookup:async()=>{if(opts.lookupError)throw Error('UI refresh failed')},ethers:{BrowserProvider:Provider,Contract:function(address,abi,p){if(opts.sponsored!==false)assert.equal(p.kind,'community');return contracts[address]},TypedDataEncoder:{getPayload:(domain,types,message)=>({domain,types,message:Object.fromEntries(Object.entries(message).map(([k,v])=>[k,typeof v==='bigint'?String(v):v]))})},parseUnits:()=>10n,getAddress:s=>s,formatEther:String},CONFIG:{token:'token',registry:'registry',provisional:'provisional',minter:MINTER,symbol:'RTFL',sponsorUrl:'https://example.test'},tokenABI:[],primaryABI:[],perABI:[],minterABI:[],fetch:async()=>{sponsorCalls++;assert(!active.has('mintReminder'));if(opts.fetchError)throw new TypeError('network');return {ok:!opts.httpError,status:opts.httpError??200,json:async()=>opts.sponsorResponse||({ok:!opts.httpError,hash:opts.httpError?undefined:H})}}};
 vm.createContext(context);vm.runInContext(mintFunctions+handler,context);
 context.updateMint();const disabled=$('mintButton').disabled;await $('mintButton').onclick();assert.equal(active.size,0);
 // Validate every emitted analytics event has consistent metadata and contains no secrets.
 for(const e of events){assert.equal(e.attemptId,'11111111-1111-4111-8111-111111111111');assert.equal(e.walletMethod,opts.wc?'walletconnect':'browser');assert.equal(e.mintMode,opts.sponsored===false?'self_paid':'sponsored');assert(!JSON.stringify(e).includes('signature-secret'));assert(!JSON.stringify(e).includes(H));}
 return {events:events.map(e=>e.event),detail:events,disabled,walletCalls,communityCalls,sponsorCalls};
}
(async()=>{
 for(const opts of [{localRemaining:0n},{disconnected:true},{busy:true}]){
  const a=await run(opts);assert(a.disabled);assert.deepEqual(a.events,[]);
 }
 const stale=await run({liveRemaining:0n});assert.deepEqual(stale.events,['mint_attempt','mint_ineligible']);assert.equal(stale.detail.at(-1).errorCode,'no_remaining_rights');
 assert.deepEqual((await run({liveRemaining:5n})).events,['mint_attempt','mint_ineligible']);
 assert.deepEqual((await run({wrongChain:true,sponsored:false})).events,['mint_attempt','mint_preflight_error']);
 assert.deepEqual((await run({signError:'ACTION_REJECTED',wc:true})).events,['mint_attempt','mint_click','mint_signature_requested','mint_rejected']);
 assert.deepEqual((await run({signError:4200})).events,['mint_attempt','mint_click','mint_signature_requested','mint_signature_error']);
 const sponsorPrefix=['mint_attempt','mint_click','mint_signature_requested','mint_signature_received','mint_sponsor_requested'];
 assert.deepEqual((await run({httpError:500})).events,[...sponsorPrefix,'mint_sponsor_error','mint_unconfirmed']);
 assert.deepEqual((await run({fetchError:true})).events,[...sponsorPrefix,'mint_sponsor_error','mint_unconfirmed']);
 const lost=await run({fetchError:true});assert.equal(lost.detail.at(-1).errorCode,'sponsor_request_lost');
 const recovering=await run({httpError:503,sponsorResponse:{ok:false,attempted:false,broadcast:false,hash:'',code:'sponsor_recovering'}});
 assert.deepEqual(recovering.events,[...sponsorPrefix,'mint_sponsor_error','mint_preflight_error']);assert.equal(recovering.detail.at(-1).errorCode,'sponsor_recovering');
 const unknown=await run({httpError:503,sponsorResponse:{ok:false,attempted:true,broadcast:false,hash:H,code:'sponsor_broadcast_uncertain'}});
 assert.deepEqual(unknown.events,[...sponsorPrefix,'mint_sponsor_error','mint_unconfirmed']);assert.equal(unknown.detail.at(-1).errorCode,'sponsor_broadcast_uncertain');
 const pending=await run({httpError:503,sponsorResponse:{ok:false,attempted:true,broadcast:true,hash:H,code:'sponsor_confirmation_pending'}});
 assert.deepEqual(pending.events,[...sponsorPrefix,'mint_tx_submitted','mint_sponsor_error','mint_unconfirmed']);assert.equal(pending.detail.at(-1).errorCode,'sponsor_confirmation_pending');
 const revert=await run({httpError:400,sponsorResponse:{ok:false,attempted:true,broadcast:true,hash:H,code:'sponsor_tx_reverted'}});
 assert.deepEqual(revert.events,[...sponsorPrefix,'mint_tx_submitted','mint_sponsor_error','mint_failed']);assert.equal(revert.detail.at(-1).errorCode,'sponsor_tx_reverted');
 const rights=await run({httpError:400,sponsorResponse:{ok:false,attempted:false,broadcast:false,hash:'',code:'sponsor_insufficient_rights'}});
 assert.deepEqual(rights.events,[...sponsorPrefix,'mint_sponsor_error','mint_ineligible']);

 assert.deepEqual((await run({noReceipt:true})).events,[...sponsorPrefix,'mint_tx_submitted','mint_confirmation_error','mint_unconfirmed']);
 assert.deepEqual((await run({receiptStatus:0})).events,[...sponsorPrefix,'mint_tx_submitted','mint_confirmation_error','mint_failed']);
 assert.deepEqual((await run({})).events,[...sponsorPrefix,'mint_tx_submitted','mint_success']);
 assert.deepEqual((await run({lookupError:true})).events,[...sponsorPrefix,'mint_tx_submitted','mint_success']);
 assert.deepEqual((await run({sponsored:false,noGas:true})).events,['mint_attempt','mint_click','mint_preflight_error']);
 assert.deepEqual((await run({sponsored:false,sendError:4001})).events,['mint_attempt','mint_click','mint_wallet_tx_requested','mint_rejected']);
 assert.deepEqual((await run({sponsored:false})).events,['mint_attempt','mint_click','mint_wallet_tx_requested','mint_tx_submitted','mint_success']);
 assert.deepEqual((await run({sponsored:false,waitError:'TIMEOUT'})).events,['mint_attempt','mint_click','mint_wallet_tx_requested','mint_tx_submitted','mint_confirmation_error','mint_unconfirmed']);
 const legacy=await run({wrongChain:true,wc:true});
 assert.deepEqual(legacy.events,[...sponsorPrefix,'mint_tx_submitted','mint_success']);
 assert.deepEqual(legacy.communityCalls,['verified-community','verified-community']);
 assert(legacy.walletCalls.every(c=>['eth_accounts','eth_signTypedData_v4'].includes(c)));
 assert.equal(legacy.sponsorCalls,1);
 const changed=await run({accountChanged:true});
 assert.equal(changed.sponsorCalls,0);
 assert.equal(changed.detail.at(-1).errorCode,'wallet_changed');
 const unavailable=await run({communityDown:true});
 assert.equal(unavailable.sponsorCalls,0);
 assert(!unavailable.walletCalls.includes('eth_signTypedData_v4'));
 console.log('Existing mint flow cases and 5 new structured sponsor response cases passed');
 // Every minted event and explicit fixed category must be allowlisted server-side.
 const server=fs.readFileSync(p+'analytics/server.js','utf8');
 const allowed=new Set(server.match(/events=new Set\('([^']+)'/)[1].split(' '));
 for(const [,event] of handler.matchAll(/trackMint\('([^']+)'/g))assert(allowed.has(event),event);
 const allowedErrors=new Set(server.match(/errorCodes=new Set\('([^']+)'/)[1].split(' '));
 for(const [,code] of handler.matchAll(/(?:fail\(|return )'([a-z_]+)'/g))assert(allowedErrors.has(code),code);
 for(const code of Object.keys(require('../sponsor-engine').CODES))assert(allowedErrors.has(code),code);
 const frontendCodes=new Set(handler.match(/sponsorErrorCodes=new Set\('([^']+)'/)[1].split(' '));
 for(const code of frontendCodes)assert(allowedErrors.has(code),code);
 console.log('All signer, frontend and analytics error-code allowlists checked');
})().catch(e=>{console.error(e);process.exitCode=1});
