const primaryABI=['function getRecords(address) view returns(tuple(address wallet,uint8 vc,uint32 batch,uint256 allocation0,uint256 allocation1,uint256 bonus,uint256[4] claims)[])','function getRights(address) view returns(uint256)','function registryLocked() view returns(bool)','function recordCount() view returns(uint256)','function walletCount() view returns(uint256)'];
const perABI=['function getIds(address) view returns(bytes32[])','function getRecord(bytes32) view returns(tuple(bytes32 id,address original,address replacement,bool amountKnown,uint256 candidateWei))','function registryLocked() view returns(bool)','function recordCount() view returns(uint256)'];
const tokenABI=['function balanceOf(address) view returns(uint256)','function symbol() view returns(string)','function decimals() view returns(uint8)','function mintingLocked() view returns(bool)'];
let walletProvider=null, connected='', lastWallet='', wc=false, busy=false;
const fmt=n=>{const [a,b]=ethers.formatUnits(n,18).split('.');return BigInt(a).toLocaleString('en-US')+(b&&b!=='0'?'.'+b:'');};
const fmtSummary=n=>{const t=(n+50000000000000000n)/100000000000000000n;return (t/10n).toLocaleString('en-US')+'.'+(t%10n).toString();};
const msg=e=>e.shortMessage||e.message||String(e);
function link(el,label,url){const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';el.append(a);}
function mintTransactionStatus(prefix,hash,suffix=''){
 const el=$('mintStatus');
 el.replaceChildren(document.createTextNode(prefix));
 if(/^0x[0-9a-fA-F]{64}$/.test(hash)){
  const url=explorerLink('txPath',hash);if(url)link(el,hash,url);else el.append(document.createTextNode(hash));
  if(el.lastChild.style)el.lastChild.style.overflowWrap='anywhere';
 }else el.append(document.createTextNode(hash));
 el.append(document.createTextNode(suffix));
}
function metric(label,value){const d=document.createElement('div');d.className='metric';const s=document.createElement('small');s.textContent=label;const b=document.createElement('strong');b.textContent=fmtSummary(value);d.append(s,b);$('metrics').append(d);}
const minterABI=['function getMintedRights(address) view returns(uint256)','function getRemainingRights(address) view returns(uint256)','function claim(uint256 amount)','function nonces(address) view returns(uint256)'];
let mintRemaining=null, mintInProgress=false;
function resetMint(){mintRemaining=null;$('mintAmount').value='';$('mintAll').checked=false;$('mintRights').textContent='Be sure your claims wallet is connected and your Historical Entitlement is displayed. This can take time if you have several batches.';updateMint();}
function selectedMintAmount(){return $('mintAll').checked?mintRemaining:ethers.parseUnits($('mintAmount').value,18);}
function updateMint(){const ready=mintRemaining!==null&&mintRemaining>0n&&!!walletProvider&&!!connected&&connected===lastWallet&&!busy&&!mintInProgress;$('mintAll').disabled=!ready;$('mintAmount').disabled=!ready||$('mintAll').checked;let valid=false;try{const n=selectedMintAmount();valid=n>0n&&n<=mintRemaining;}catch{}$('mintButton').disabled=!(ready&&valid);
if(!busy)$('mintStatus').textContent=ready?'':'Connect the eligible wallet and look up remaining Rights.';}
$('mintAll').onchange=()=>{$('mintAmount').value=$('mintAll').checked&&mintRemaining!==null?fmtSummary(mintRemaining):'';updateMint();};$('mintAmount').oninput=updateMint;
async function lookup(ev){ev?.preventDefault();if(busy||(ev&&(connected||connecting||disconnecting)))return;busy=true;const generation=connectionGeneration;window.RTFLAnalytics?.track('rights_lookup');$('read').disabled=true;$('results').hidden=$('per').hidden=true;lastWallet='';resetMint();$('validate').disabled=true;readingRights=true;renderWalletStatus();$('status').textContent='';try{const w=ethers.getAddress($('wallet').value.trim());const data=await withRpc(async p=>{const c=new ethers.Contract(CONFIG.registry,primaryABI,p), q=new ethers.Contract(CONFIG.provisional,perABI,p);const blockTag=await p.getBlockNumber();const opt={blockTag};const [records,rights,locked,count,wallets,ids,plocked]=await Promise.all([c.getRecords(w,opt),c.getRights(w,opt),c.registryLocked(opt),c.recordCount(opt),c.walletCount(opt),q.getIds(w,opt),q.registryLocked(opt)]);const candidates=await Promise.all(ids.map(id=>q.getRecord(id,opt)));return {records,rights,locked,count,wallets,candidates,plocked,blockTag};});if(generation!==connectionGeneration)return;let a=0n,b=0n,bonus=0n,claimed=0n;$('rows').replaceChildren();for(const r of data.records){const sum=r.claims.reduce((x,y)=>x+y,0n);a+=r.allocation0;b+=r.allocation1;bonus+=r.bonus;claimed+=sum;const card=document.createElement('div');card.className='allocation-package';const heading=document.createElement('h3');heading.textContent='Package '+($('rows').children.length+1);card.append(heading);const dl=document.createElement('dl');const labels=['Vesting Contract','Batch','No Vesting','Vesting','Bonus','Claim 1','Claim 2','Claim 3','Claim 4','Rights (RTFL)'];const values=['Vesting Contract '+r.vc,String(r.batch),...[r.allocation0,r.allocation1,r.bonus,...r.claims,r.allocation0+r.allocation1+r.bonus-sum].map(fmtSummary)];labels.forEach((label,i)=>{const row=document.createElement('div');if(i===9)row.className='allocation-rights';const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=values[i];row.append(dt,dd);dl.append(row);});card.append(dl);$('rows').append(card);}if(a+b+bonus-claimed!==data.rights)throw Error('Registry totals mismatch');$('metrics').replaceChildren();metric('Allocation Purchased',a+b);metric('Claimed BDAG',claimed);metric('Rightful Tokens (RTFL)',data.rights);$('bonusSummary').textContent='Bonus BDAG: '+fmtSummary(bonus)+' (included in Rights, not Allocation Purchased). '+(data.locked?'Rights shown are entitlement, not minted tokens.':'Preliminary Rights — registry not locked; not minted tokens.');$('address').textContent='Results for wallet: '+w;$('summary').textContent=`${data.records.length} packages · Registry: ${data.locked?'LOCKED':'UNLOCKED — preliminary'} · ${data.count} records / ${data.wallets} wallets · Block ${data.blockTag}`;$('candidates').replaceChildren();for(const r of data.candidates){const d=document.createElement('div');d.className='candidate';d.textContent=`Candidate ${r.id} | Original: ${r.original} | Replacement: ${r.replacement===ethers.ZeroAddress?'Not recorded':r.replacement} | Candidate BDAG: ${r.amountKnown?fmt(r.candidateWei):'Unknown'}`;$('candidates').append(d);}$('per').hidden=data.candidates.length===0;$('results').hidden=false;lastWallet=w;if(data.rights>0n)window.RTFLAnalytics?.track('rights_found');else if(data.rights===0n)window.RTFLAnalytics?.track('zero_rights_found');if(CONFIG.minter&&CONFIG.token&&data.locked){try{const [minted,remaining]=await withRpc(async p=>{const m=new ethers.Contract(CONFIG.minter,minterABI,p);const blockTag=await p.getBlockNumber();return Promise.all([m.getMintedRights(w,{blockTag}),m.getRemainingRights(w,{blockTag})]);});if(generation!==connectionGeneration)return;if(minted+remaining!==data.rights)throw Error('Minter and registry totals mismatch');mintRemaining=remaining;$('mintRights').textContent='Previously minted: '+fmt(minted)+' RTFL · Remaining: '+fmt(remaining)+' RTFL';}catch(e){$('mintRights').textContent='Minting records unavailable: '+msg(e);}}else{$('mintRights').textContent='Production minting records unavailable.';}if(generation!==connectionGeneration)return;$('status').textContent=data.records.length?'':'No primary allocation records for this address.';if(!data.plocked)$('status').textContent+=($('status').textContent?' ':'')+'Provisional registry is not locked.';if(CONFIG.token){$('validate').disabled=false;try{const balance=await withRpc(p=>new ethers.Contract(CONFIG.token,tokenABI,p).balanceOf(w));if(generation===connectionGeneration)$('tokenStatus').textContent='RTFL balance: '+fmt(balance);}catch(e){$('tokenStatus').textContent='Token balance unavailable: '+msg(e);}}}catch(e){$('status').textContent=msg(e);}finally{readingRights=false;busy=false;renderWalletStatus();$('read').disabled=!!connected;updateMint();}}
let connecting=false, disconnecting=false, detachWallet=()=>{};
let walletChain='', readingRights=false, connectionGeneration=0;
function renderWalletStatus(){
 const retrieved=!!lastWallet&&!$('results').hidden;
 const previous=!$('results').hidden&&!retrieved;
 if(previous)$('address').textContent=$('address').textContent.replace(/^Results for wallet: /,'Previous results for wallet: ');
 let message;
 if(disconnecting)message='Disconnecting wallet…';
 else if(connected){
  message='Connected: '+connected+(walletChain?' / chain '+walletChain:'');
  if(readingRights)message+=' — Reading Historical Entitlement…';
  else if(retrieved)message+=' — Historical Entitlement retrieved.';
 }else if(connecting)message='Waiting on wallet connection. Open your wallet app or browser wallet and approve the connection request. Then return here.';
 else if(readingRights)message='Reading Historical Entitlement…';
 else if(retrieved)message='Historical Entitlement retrieved. Connect your claims wallet to mint RTFL.';
 else message='No wallet connected.';
 if(previous)message+=' — Previous wallet results shown below.';
 $('walletStatus').textContent=message;
}
// Reown's independent session state is diagnostic, not the dApp connection state.
if($('reownState'))$('reownState').hidden=true;

// Highlight only while a wallet approval request is outstanding.
async function awaitWalletApproval(reminderId,request){
 const reminder=$(reminderId);
 reminder?.classList.add('wallet-approval-pending');
 try{return await request();}
 finally{reminder?.classList.remove('wallet-approval-pending');}
}

// Wallet requests can remain pending when an app reports a network failure
// locally. Bound the wait so a failed attempt cannot leave the UI stuck.
async function connectionRequest(work,timeoutMs,message){
 let timer;
 try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),timeoutMs);})]);}
 finally{clearTimeout(timer);}
}
function showConnectionFailure(){
 $('connectionFailure').hidden=false;
}
// Wallet authorization alone is not a completed connection. Require a
// fresh Community RPC before enabling any wallet-connected actions.
async function verifyWalletRpc(provider){
 await connectionRequest(async()=>{
  const tip=await provider.request({method:'eth_getBlockByNumber',params:['latest',false]});
  const timestamp=Number(BigInt(tip?.timestamp??'0'));
  const age=Date.now()/1000-timestamp;
  if(!tip?.hash||!tip?.number||!Number.isFinite(timestamp)||timestamp<=0||age>=60||age< -60)throw Error('Wallet RPC has no fresh block');
  await identity((method,params)=>provider.request({method,params}));
 },10000,'Wallet RPC check timed out');
}
async function connect(useWC){
 if(connecting||disconnecting||busy)return;
 connecting=true; $('connect').disabled=$('wc').disabled=true;
 clearConnection();
 $('connectionFailure').hidden=true;$('rpcCopyStatus').textContent='';
 $('status').textContent='';renderWalletStatus();
 let provider;
 try{
  await awaitWalletApproval('connectReminder',()=>connectionRequest(async()=>{
   if(useWC){if(!REOWN_PROJECT_ID)throw Error('Set the public Reown project ID in config.js first.');await import('./walletconnect.js');provider=await window.RightfulWalletConnect.connect();}
   else{
    provider=window.ethereum;if(!provider)throw Error('No browser wallet detected. Use WalletConnect.');
    // An injected wallet may emit a disconnect while its approval request is
    // still unresolved. Treat that as a connection failure immediately.
    let onDisconnect;
    const disconnected=new Promise((_,reject)=>{onDisconnect=()=>reject(Error('Wallet disconnected during connection'));});
    provider.on?.('disconnect',onDisconnect);
    try{await connectionRequest(()=>Promise.race([provider.request({method:'eth_requestAccounts'}),disconnected]),90000,'Wallet connection timed out. Check your wallet RPC and try again.');}
    finally{provider.removeListener?.('disconnect',onDisconnect);}
   }
  },useWC?130000:91000,'Wallet connection timed out. Check your wallet RPC and try again.'));
  if(!provider||typeof provider.request!=='function')throw Error('Wallet connection was not completed. Please reconnect.');
  const accounts=await connectionRequest(()=>provider.request({method:'eth_accounts'}),10000,'Wallet accounts request timed out');
  if(!accounts?.length)throw Error('No connected account');
  // Keep the address available for an address-only lookup even if RPC verification fails.
  const account=ethers.getAddress(accounts[0]);
  $('wallet').value=account;
  $('walletStatus').textContent='Verifying wallet Community RPC…';
  await verifyWalletRpc(provider);
  // Re-check the approved account after network verification.
  const currentAccounts=await connectionRequest(()=>provider.request({method:'eth_accounts'}),10000,'Wallet accounts request timed out');
  if(!currentAccounts?.length||ethers.getAddress(currentAccounts[0])!==account)throw Error('Wallet changed; reconnect first');
  connected=account;walletProvider=provider;wc=useWC;walletChain='1404';
  $('read').disabled=true;$('wallet').value=connected;renderWalletStatus();$('disconnect').disabled=false;$('addToken').disabled=!CONFIG.token;
  const changed=()=>{if(walletProvider===provider&&!disconnecting)clearConnection();};
  const lost=()=>{if(walletProvider===provider&&!disconnecting){clearConnection();showConnectionFailure();}};
  for(const event of ['accountsChanged','chainChanged'])provider.on?.(event,changed);
  provider.on?.('disconnect',lost);
  detachWallet=()=>{for(const event of ['accountsChanged','chainChanged'])provider.removeListener?.(event,changed);provider.removeListener?.('disconnect',lost);};
  window.RTFLAnalytics?.track('wallet_connected');await lookup();
 }catch(e){const failedToConnect=!connected;clearConnection();$('status').textContent=msg(e);$('connectionFailure').hidden=!failedToConnect;}
 finally{connecting=false;renderWalletStatus();$('read').disabled=busy||!!connected;$('connect').disabled=$('wc').disabled=false;}
}
function clearConnection(){
 $('connectionFailure').hidden=true;$('rpcCopyStatus').textContent='';
 connectionGeneration++;
 const detach=detachWallet;detachWallet=()=>{};walletProvider=null;connected='';walletChain='';wc=false;lastWallet='';
 $('validate').disabled=true;$('tokenStatus').textContent='';$('tokenMessage').textContent='';$('walletTokenMessage').textContent='';
 try{detach();}catch{}
 $('read').disabled=busy||connecting||disconnecting;resetMint();renderWalletStatus();$('disconnect').disabled=true;$('addToken').disabled=true;
}
async function addToken(){try{if(!walletProvider||!CONFIG.token)throw Error('Connect wallet and configure token first');const raw=walletProvider;await identity((method,params)=>raw.request({method,params}));const token=ethers.getAddress(CONFIG.token);await withRpc(async p=>{const c=new ethers.Contract(token,tokenABI,p);if(await c.symbol()!==CONFIG.symbol||Number(await c.decimals())!==CONFIG.decimals)throw Error('Token metadata mismatch');});if(walletProvider!==raw)throw Error('Wallet changed; reconnect first');$('walletTokenMessage').textContent='Waiting for wallet approval. Review and approve the RTFL token import in your wallet.';const ok=await awaitWalletApproval('walletTokenMessage',()=>raw.request({method:'wallet_watchAsset',params:{type:'ERC20',options:{address:token,symbol:CONFIG.symbol,decimals:CONFIG.decimals}}}));$('walletTokenMessage').textContent=ok?'Wallet accepted token import.':'Token import not confirmed.';}catch(e){$('walletTokenMessage').textContent=msg(e)+' — use manual import if unsupported.';}}
async function validate(){
 const w=lastWallet, button=$('validate'), status=$('tokenMessage');
 if(!w||!CONFIG.token){status.textContent='Look up a wallet first; explorer unavailable.';return;}
 button.disabled=true;
 status.textContent='Checking explorer freshness…';
 const tab=window.open('about:blank','_blank');
 if(tab)tab.opener=null;

 async function height(url,extract){
  try{const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('HTTP '+r.status);const h=Number(extract(await r.json()));return Number.isSafeInteger(h)&&h>0?h:null;}catch{return null;}
 }
 try{
  await loadNetwork();const candidates=[...explorers];if(!candidates.length)throw Error('No enabled explorers');
  const heights=await Promise.all(candidates.map(e=>height(e.url+e.heightApi,j=>e.type==='blockscout'?j.items[0].height:e.type==='phantom'?j.highest_indexed_block:null)));
  const ages=await withRpc(async p=>{
   const latest=await p.getBlock('latest');if(!latest||Date.now()/1000-latest.timestamp>=60)throw Error('RPC tip stale');
   return Promise.all(heights.map(async h=>{if(h===null||h>latest.number)return Infinity;try{const b=await p.getBlock(h);return b?Math.max(0,Date.now()/1000-b.timestamp):Infinity;}catch{return Infinity;}}));
  });
  if(lastWallet!==w){tab?.close();return;}
  const i=ages.findIndex(age=>age<60);
  if(i===-1){tab?.close();status.textContent='Check later. Explorers are behind.';return;}
  const chosen=candidates[i];const url=chosen.url+chosen.addressPath.replace('{address}',encodeURIComponent(w));
  status.textContent='Find RTFL in this wallet’s explorer token holdings.';
  if(tab&&!tab.closed)tab.location.replace(url);
  status.append(document.createTextNode(' '));link(status,'Open explorer ↗',url);
 }catch(e){tab?.close();if(lastWallet===w)status.textContent='Check later. Explorers are behind.';}
 finally{button.disabled=!lastWallet||!CONFIG.token;}
}
$('copyCommunityRpc').onclick=async()=>{
 try{await navigator.clipboard.writeText('https://rpc.community.bdag-us.org');$('rpcCopyStatus').textContent='RPC address copied.';}
 catch{$('rpcCopyStatus').textContent='Copy manually: https://rpc.community.bdag-us.org';}
};
$('lookup').onsubmit=lookup;$('connect').onclick=()=>connect(false);$('wc').onclick=()=>connect(true);$('disconnect').onclick=async()=>{
 if(busy||connecting||disconnecting)return;
 disconnecting=true;renderWalletStatus();
 const provider=walletProvider, wasWC=wc;
 $('disconnect').disabled=true; $('connect').disabled=true; $('wc').disabled=true;
 let warning='';
 try{
  if(wasWC)await window.RightfulWalletConnect.disconnect();
  else if(provider){
   await provider.request({method:'wallet_revokePermissions',params:[{eth_accounts:{}}]});
  }
 }catch(e){warning='Disconnected from Rightful locally. Wallet permission revocation was not confirmed: '+msg(e);}
 finally{
  clearConnection(); disconnecting=false; wc=false; lastWallet='';renderWalletStatus();$('read').disabled=false;
  $('wallet').value=''; $('results').hidden=true; $('per').hidden=true;renderWalletStatus();
  $('validate').disabled=true; $('tokenStatus').textContent=''; $('tokenMessage').textContent=''; $('walletTokenMessage').textContent=''; $('status').textContent='';
  $('connect').disabled=false; $('wc').disabled=false;
  if(warning)$('status').textContent=warning;
 }
};$('addToken').onclick=addToken;$('copyToken').onclick=async()=>{try{await navigator.clipboard.writeText(CONFIG.token);$('walletTokenMessage').textContent='Token contract address copied.';}catch(e){$('walletTokenMessage').textContent=CONFIG.token;}};$('validate').onclick=validate;$('check').onclick=async()=>{try{await withRpc(p=>p.getBlockNumber());}catch(e){$('status').textContent=msg(e);}};
(async()=>{try{await loadNetwork();$('copyToken').disabled=!CONFIG.token;$('tokenStatus').textContent='';await withRpc(p=>p.getBlockNumber());}catch(e){$('status').textContent=msg(e);}})();

// Mint diagnostics: fixed categories only; never send wallet addresses, signatures,
// calldata, transaction hashes or raw errors to analytics.
function mintErrorCode(e){
 const codes=[e?.code,e?.error?.code,e?.info?.error?.code,e?.info?.error?.data?.originalError?.code,e?.cause?.code].map(String);
 const m=String(e?.shortMessage||e?.message||'').toLowerCase();
 if(codes.some(c=>['4001','ACTION_REJECTED'].includes(c))||/user (rejected|denied|cancelled|canceled)/.test(m))return 'user_rejected';
 if(codes.some(c=>['4200','-32601','UNSUPPORTED_OPERATION'].includes(c))||/not supported|method not found|unsupported method/.test(m))return 'unsupported_method';
 if(codes.includes('INSUFFICIENT_FUNDS'))return 'insufficient_gas';
 if(codes.includes('CALL_EXCEPTION'))return 'contract_revert';
 if(codes.includes('NONCE_EXPIRED')||codes.includes('REPLACEMENT_UNDERPRICED'))return 'nonce_error';
 if(codes.includes('TRANSACTION_REPLACED'))return 'transaction_replaced';
 if(codes.includes('TIMEOUT')||e?.name==='TimeoutError'||e?.name==='AbortError'||/timed? out|timeout/.test(m))return 'timeout';
 if(codes.some(c=>['NETWORK_ERROR','SERVER_ERROR','OFFCHAIN_FAULT','-32000','-32603','4900','4901'].includes(c))||e?.name==='TypeError')return 'rpc_or_network';
 if(m==='wrong chain id'||m==='wrong community fork')return 'wrong_network';
 if(m==='wallet changed'||m==='no connected account')return 'wallet_changed';
 return 'other';
}

// Server errors are fixed categories; never track arbitrary response text.
const sponsorErrorCodes=new Set('sponsor_disabled sponsor_busy sponsor_recovering sponsor_pending_nonce sponsor_invalid_request sponsor_invalid_deadline sponsor_insufficient_rights sponsor_contract_revert sponsor_fee_limit sponsor_budget_exhausted sponsor_insufficient_funds sponsor_network_mismatch sponsor_rpc_failure sponsor_internal_error sponsor_broadcast_uncertain sponsor_confirmation_pending sponsor_tx_reverted sponsor_receipt_mismatch sponsor_nonce_consumed sponsor_authorization_expired sponsor_request_lost'.split(' '));
// Never retry a transaction automatically across RPCs.
$('mintButton').onclick=async()=>{
 // This gate precedes ALL mint analytics and refuses disconnected, stale UI,
 // zero remaining, invalid amount and duplicate/in-progress clicks.
 if(busy||mintInProgress||!walletProvider||!connected||connected!==lastWallet||mintRemaining===null||mintRemaining<=0n)return;
 let amount;try{amount=selectedMintAmount();if(amount<=0n||amount>mintRemaining)return;}catch{return;}
 const raw=walletProvider,w=connected,sponsored=$('sponsored').checked,mode=sponsored?'sponsored':'self_paid',walletMethod=wc?'walletconnect':'browser';
 let attemptId='';try{attemptId=crypto.randomUUID();}catch{}
 let hash='', submitted=false, confirmed=false, failedReceipt=false, stage='network', reason='';
 function trackMint(event,errorCode=''){
  // Analytics must never interrupt minting.
  try{window.RTFLAnalytics?.track(event,undefined,{attemptId,mintMode:mode,walletMethod,mintStage:stage,errorCode});}catch{}
 }
 function fail(code,message){reason=code;throw Error(message);}
 function recordHash(value,broadcast=true){
  if(typeof value==='string'&&/^0x[0-9a-fA-F]{64}$/.test(value)){hash=value;if(broadcast)trackMint('mint_tx_submitted');return true;}
  return false;
 }
 function confirm(){
  confirmed=true;trackMint('mint_success');
  // Notify the local count immediately, before the entitlement refresh.
  window.dispatchEvent(new Event('rtfl-minted'));
 }
 mintInProgress=true; busy=true; updateMint(); $('mintButton').classList.add('mint-processing'); $('mintButton').textContent='Minting RTFL…'; $('mintButton').setAttribute('aria-busy','true'); $('mintStatus').textContent='Checking mint eligibility…'; $('read').disabled=true; $('connect').disabled=true; $('wc').disabled=true; $('disconnect').disabled=true;
 trackMint('mint_attempt');
 try{
  const generation=connectionGeneration;
  async function checkWalletAccount(){
   if(walletProvider!==raw||connected!==w||connectionGeneration!==generation)fail('wallet_changed','Wallet changed');
   const accounts=await raw.request({method:'eth_accounts'});
   if(walletProvider!==raw||connected!==w||connectionGeneration!==generation||!accounts?.length||ethers.getAddress(accounts[0])!==w)fail('wallet_changed','Wallet changed');
  }
  // Sponsored minting uses the site's verified Community RPC exclusively for
  // contract/entitlement/nonce reads. Only account checks and authorization
  // signing use the wallet. Self-paid minting still requires the correct fork.
  let provider, minter;
  async function readMintState(p){
   const token=new ethers.Contract(CONFIG.token,tokenABI,p);
   const registry=new ethers.Contract(CONFIG.registry,primaryABI,p);
   const provisional=new ethers.Contract(CONFIG.provisional,perABI,p);
   const m=new ethers.Contract(CONFIG.minter,minterABI,p);
   const opt={blockTag:await p.getBlockNumber()};
   const [symbol,decimals,tokenLocked,registryLocked,provisionalLocked,rights,minted,remaining,nonce]=await Promise.all([
    token.symbol(opt),token.decimals(opt),token.mintingLocked(opt),registry.registryLocked(opt),provisional.registryLocked(opt),
    registry.getRights(w,opt),m.getMintedRights(w,opt),m.getRemainingRights(w,opt),sponsored?m.nonces(w,opt):Promise.resolve(null)
   ]);
   return {symbol,decimals,tokenLocked,registryLocked,provisionalLocked,rights,minted,remaining,nonce};
  }
  let state;
  if(sponsored){
   stage='wallet';await checkWalletAccount();
   stage='network';state=await withRpc(readMintState);
  }else{
   try{await identity((method,params)=>raw.request({method,params}));}
   catch(e){fail(mintErrorCode(e),'Your wallet must use the Community RPC for self-paid minting. Use sponsored minting or update your wallet RPC to https://rpc.community.bdag-us.org.');}
   stage='wallet';
   provider=new ethers.BrowserProvider(raw);
   const signer=await provider.getSigner(w);
   minter=new ethers.Contract(CONFIG.minter,minterABI,signer);
   stage='contracts';state=await readMintState(provider);
  }
  stage='contracts';
  if(state.symbol!==CONFIG.symbol||Number(state.decimals)!==18||!state.tokenLocked||!state.registryLocked||!state.provisionalLocked)fail('contract_checks','Production contract checks failed');
  stage='rights';
  const {rights,minted,remaining}=state;
  if(minted+remaining!==rights)fail('rights_mismatch','Rights changed or mismatch; refresh lookup');
  if(remaining<=0n)fail('no_remaining_rights','No remaining Rights; refresh lookup');
  if(amount>remaining)fail('amount_exceeds_remaining','Rights changed or mismatch; refresh lookup');
  await checkWalletAccount();
  // Only count mint_click once live, positive entitlement and amount are verified.
  trackMint('mint_click');
  if(sponsored){
   stage='sponsor_setup';
   if(!CONFIG.sponsorUrl)fail('sponsor_not_configured','Sponsor URL not configured');
   const nonce=state.nonce,deadline=BigInt(Math.floor(Date.now()/1000)+300);
   stage='signature';
   $('mintStatus').textContent='Waiting for your signature. Open your wallet app or browser wallet, review and approve the mint authorization. Gas paid by ';link($('mintStatus'),'Project Redbird','whitepaper.html');$('mintStatus').append('.');
   trackMint('mint_signature_requested');
   const payload=ethers.TypedDataEncoder.getPayload({name:'Rightful Rights Minter',version:'1',chainId:1404,verifyingContract:CONFIG.minter},{Claim:[{name:'wallet',type:'address'},{name:'amount',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},{wallet:w,amount,nonce,deadline});
   // Same EIP-712 authorization as before, without starting a wallet-backed
   // BrowserProvider (which can query the offline legacy RPC).
   const signature=await awaitWalletApproval('mintReminder',()=>raw.request({method:'eth_signTypedData_v4',params:[w.toLowerCase(),JSON.stringify(payload)]}));
   trackMint('mint_signature_received');
   await checkWalletAccount();
   stage='sponsor';submitted=true;
   $('mintStatus').textContent='Submitting sponsored mint and waiting for confirmation…';
   trackMint('mint_sponsor_requested');
   let response;
   try{response=await fetch(CONFIG.sponsorUrl.replace(/\/$/,'')+'/mint',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({wallet:w,amount:String(amount),deadline:String(deadline),signature})});}
   catch{fail('sponsor_request_lost','Sponsor response unavailable. Check Rights and transaction history before retrying.');}
   let result;try{result=await response.json();}catch{fail(response.ok?'sponsor_invalid_response':response.status>=500?'sponsor_http_5xx':'sponsor_http_4xx','Sponsor returned an unreadable response');}
   // A signed hash may be known before broadcast. Only count submission when
   // the signer has evidence the transaction was accepted (or mined).
   recordHash(result?.hash,result?.broadcast!==false);
   if(!response.ok||!result?.ok){
    const code=sponsorErrorCodes.has(result?.code)?result.code:response.ok?'sponsor_rejected':response.status>=500?'sponsor_http_5xx':'sponsor_http_4xx';
    // New signer explicitly distinguishes rejection before submission from an
    // uncertain transaction. Legacy responses retain conservative handling.
    if(sponsorErrorCodes.has(result?.code)&&result.attempted===false&&!hash)submitted=false;
    if(code==='sponsor_tx_reverted'&&hash)failedReceipt=true;
    fail(code,result?.error||'Sponsor rejected request');
   }
   if(!hash)fail('missing_tx_hash','Sponsor did not return a transaction hash');
   stage='confirmation';
   let receipt;
   try{
    receipt=await withRpc(async p=>{
     const r=await p.getTransactionReceipt(hash);
     if(!r)throw Error('Sponsored transaction not visible on this RPC yet');
     return r;
    });
   }catch(e){fail('receipt_missing','Check sponsored transaction on explorer before retrying');}
   if(receipt.status===0){failedReceipt=true;fail('transaction_reverted','Sponsored mint transaction reverted');}
   if(receipt.status!==1||receipt.to?.toLowerCase()!==CONFIG.minter.toLowerCase())fail('receipt_mismatch','Check sponsored transaction on explorer');
   confirm();
   busy=false;await lookup();mintTransactionStatus('Sponsored mint confirmed: '+fmt(amount)+' RTFL · ',hash);window.dispatchEvent(new Event('rtfl-mint-refresh'));return;
  }
  stage='gas';
  await minter.claim.staticCall(amount);
  const gas=await minter.claim.estimateGas(amount);
  const fees=await provider.getFeeData();
  const price=fees.maxFeePerGas??fees.gasPrice;
  if(price===null)fail('gas_price_unavailable','Cannot estimate gas price');
  if(await provider.getBalance(w)<gas*price)fail('insufficient_gas','Insufficient BDAG for estimated gas');
  stage='wallet';
  await identity((method,params)=>raw.request({method,params}));
  await checkWalletAccount();
  stage='wallet_submit';
  $('mintStatus').textContent='Waiting for wallet confirmation. Open your wallet app or browser wallet, review and approve the mint transaction. Estimated gas cost: '+ethers.formatEther(gas*price)+' BDAG.';
  submitted=true;trackMint('mint_wallet_tx_requested');
  const tx=await awaitWalletApproval('mintReminder',()=>minter.claim(amount));
  if(!recordHash(tx.hash))fail('missing_tx_hash','Wallet did not return a transaction hash');
  stage='confirmation';
  mintTransactionStatus('Submitted: ',hash,' — waiting for confirmation.');
  const receipt=await tx.wait(1,120000);
  if(!receipt)fail('receipt_missing','Mint not confirmed');
  if(receipt.status===0){failedReceipt=true;fail('transaction_reverted','Mint transaction reverted');}
  if(receipt.status!==1)fail('receipt_mismatch','Mint not confirmed');
  confirm();
  busy=false;await lookup();
  mintTransactionStatus('Mint confirmed: '+fmt(amount)+' RTFL · ',hash);window.dispatchEvent(new Event('rtfl-mint-refresh'));
 }catch(e){
  if(!confirmed){
   // Only an observed reverted receipt is a confirmed failure. A lost or
   // ambiguous response after submission must not be treated as safe to retry.
   if(stage==='confirmation'&&e?.receipt?.status===0)failedReceipt=true;
   let code=reason||(failedReceipt?'transaction_reverted':mintErrorCode(e));
   const rejected=code==='user_rejected'&&(stage==='signature'||(stage==='wallet_submit'&&!hash));
   if(stage==='sponsor')trackMint('mint_sponsor_error',code);
   if(stage==='confirmation')trackMint('mint_confirmation_error',code);
   if(failedReceipt)trackMint('mint_failed',code);
   else if(rejected)trackMint('mint_rejected',code);
   else if(submitted)trackMint('mint_unconfirmed',code);
   else if(['no_remaining_rights','amount_exceeds_remaining','sponsor_insufficient_rights'].includes(code))trackMint('mint_ineligible',code);
   else if(stage==='signature')trackMint('mint_signature_error',code);
   else trackMint('mint_preflight_error',code);
   if(hash)mintTransactionStatus('Transaction ',hash,' — '+msg(e));
   else $('mintStatus').textContent=(submitted&&!rejected?'Submission attempted — check wallet history before retrying. ':'')+msg(e);
   if(submitted&&!rejected){mintRemaining=null;$('mintRights').textContent='Refresh Rights and check wallet history before another mint.';}
   else if(['no_remaining_rights','amount_exceeds_remaining','rights_mismatch','sponsor_insufficient_rights'].includes(code)){mintRemaining=null;$('mintRights').textContent='Rights have changed. Refresh Historical Entitlement before minting.';}
  }else{
   // Chain success is already recorded; a later UI refresh is not a mint failure.
   mintTransactionStatus('Mint confirmed: ',hash,' — refresh Historical Entitlement.');
  }
 }finally{mintInProgress=false;$('mintButton').classList.remove('mint-processing');$('mintButton').textContent='Mint RTFL';$('mintButton').removeAttribute('aria-busy');busy=false;$('read').disabled=!!connected;$('connect').disabled=false;$('wc').disabled=false;$('disconnect').disabled=!connected;const status=Array.from($('mintStatus').childNodes);updateMint();$('mintStatus').replaceChildren(...status);}
};

