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
function updateMint(){const ready=mintRemaining!==null&&mintRemaining>0n&&!!connected&&connected===lastWallet&&!busy&&!mintInProgress;$('mintAll').disabled=!ready;$('mintAmount').disabled=!ready||$('mintAll').checked;let valid=false;try{const n=selectedMintAmount();valid=n>0n&&n<=mintRemaining;}catch{}$('mintButton').disabled=!(ready&&valid);
if(!busy)$('mintStatus').textContent=ready?'':'Connect the eligible wallet and look up remaining Rights.';}
$('mintAll').onchange=()=>{$('mintAmount').value=$('mintAll').checked&&mintRemaining!==null?fmtSummary(mintRemaining):'';updateMint();};$('mintAmount').oninput=updateMint;
async function lookup(ev){ev?.preventDefault();if(busy||(ev&&(connected||connecting||disconnecting)))return;busy=true;const generation=connectionGeneration;window.RTFLAnalytics?.track('rights_lookup');$('read').disabled=true;$('results').hidden=$('per').hidden=true;lastWallet='';resetMint();$('validate').disabled=true;readingRights=true;renderWalletStatus();$('status').textContent='';try{const w=ethers.getAddress($('wallet').value.trim());const data=await withRpc(async p=>{const c=new ethers.Contract(CONFIG.registry,primaryABI,p), q=new ethers.Contract(CONFIG.provisional,perABI,p);const blockTag=await p.getBlockNumber();const opt={blockTag};const [records,rights,locked,count,wallets,ids,plocked]=await Promise.all([c.getRecords(w,opt),c.getRights(w,opt),c.registryLocked(opt),c.recordCount(opt),c.walletCount(opt),q.getIds(w,opt),q.registryLocked(opt)]);const candidates=await Promise.all(ids.map(id=>q.getRecord(id,opt)));return {records,rights,locked,count,wallets,candidates,plocked,blockTag};});if(generation!==connectionGeneration)return;let a=0n,b=0n,bonus=0n,claimed=0n;$('rows').replaceChildren();for(const r of data.records){const sum=r.claims.reduce((x,y)=>x+y,0n);a+=r.allocation0;b+=r.allocation1;bonus+=r.bonus;claimed+=sum;const card=document.createElement('div');card.className='allocation-package';const heading=document.createElement('h3');heading.textContent='Package '+($('rows').children.length+1);card.append(heading);const dl=document.createElement('dl');const labels=['Vesting Contract','Batch','No Vesting','Vesting','Bonus','Claim 1','Claim 2','Claim 3','Claim 4','Rights (RTFL)'];const values=['Vesting Contract '+r.vc,String(r.batch),...[r.allocation0,r.allocation1,r.bonus,...r.claims,r.allocation0+r.allocation1+r.bonus-sum].map(fmtSummary)];labels.forEach((label,i)=>{const row=document.createElement('div');if(i===9)row.className='allocation-rights';const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=values[i];row.append(dt,dd);dl.append(row);});card.append(dl);$('rows').append(card);}if(a+b+bonus-claimed!==data.rights)throw Error('Registry totals mismatch');$('metrics').replaceChildren();metric('Allocation Purchased',a+b);metric('Claimed BDAG',claimed);metric('Rightful Tokens (RTFL)',data.rights);$('bonusSummary').textContent='Bonus BDAG: '+fmtSummary(bonus)+' (included in Rights, not Allocation Purchased). '+(data.locked?'Rights shown are entitlement, not minted tokens.':'Preliminary Rights — registry not locked; not minted tokens.');$('address').textContent='Results for wallet: '+w;$('summary').textContent=`${data.records.length} packages · Registry: ${data.locked?'LOCKED':'UNLOCKED — preliminary'} · ${data.count} records / ${data.wallets} wallets · Block ${data.blockTag}`;$('explorer').replaceChildren();const url=explorerLink('addressPath',w);if(url)link($('explorer'),'View wallet on explorer ↗',url);$('candidates').replaceChildren();for(const r of data.candidates){const d=document.createElement('div');d.className='candidate';d.textContent=`Candidate ${r.id} | Original: ${r.original} | Replacement: ${r.replacement===ethers.ZeroAddress?'Not recorded':r.replacement} | Candidate BDAG: ${r.amountKnown?fmt(r.candidateWei):'Unknown'}`;$('candidates').append(d);}$('per').hidden=data.candidates.length===0;$('results').hidden=false;lastWallet=w;if(data.rights>0n)window.RTFLAnalytics?.track('rights_found');if(CONFIG.minter&&CONFIG.token&&data.locked){try{const [minted,remaining]=await withRpc(async p=>{const m=new ethers.Contract(CONFIG.minter,minterABI,p);const blockTag=await p.getBlockNumber();return Promise.all([m.getMintedRights(w,{blockTag}),m.getRemainingRights(w,{blockTag})]);});if(generation!==connectionGeneration)return;if(minted+remaining!==data.rights)throw Error('Minter and registry totals mismatch');mintRemaining=remaining;$('mintRights').textContent='Previously minted: '+fmt(minted)+' RTFL · Remaining: '+fmt(remaining)+' RTFL';}catch(e){$('mintRights').textContent='Minting records unavailable: '+msg(e);}}else{$('mintRights').textContent='Production minting records unavailable.';}if(generation!==connectionGeneration)return;$('status').textContent=data.records.length?'':'No primary allocation records for this address.';if(!data.plocked)$('status').textContent+=($('status').textContent?' ':'')+'Provisional registry is not locked.';if(CONFIG.token){$('validate').disabled=false;try{const balance=await withRpc(p=>new ethers.Contract(CONFIG.token,tokenABI,p).balanceOf(w));if(generation===connectionGeneration)$('tokenStatus').textContent='RTFL balance: '+fmt(balance);}catch(e){$('tokenStatus').textContent='Token balance unavailable: '+msg(e);}}}catch(e){$('status').textContent=msg(e);}finally{readingRights=false;busy=false;renderWalletStatus();$('read').disabled=!!connected;updateMint();}}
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
 }else if(connecting)message='Waiting on wallet connection. Be sure to click "connect" in your wallet app.';
 else if(readingRights)message='Reading Historical Entitlement…';
 else if(retrieved)message='Historical Entitlement retrieved. Connect your claims wallet to mint RTFL.';
 else message='No wallet connected.';
 if(previous)message+=' — Previous wallet results shown below.';
 $('walletStatus').textContent=message;
}
// Reown's independent session state is diagnostic, not the dApp connection state.
if($('reownState'))$('reownState').hidden=true;

async function connect(useWC){
 if(connecting||disconnecting||busy)return;
 connecting=true; $('connect').disabled=$('wc').disabled=true;
 clearConnection();
 $('status').textContent='';renderWalletStatus();
 let provider;
 try{
  if(useWC){if(!REOWN_PROJECT_ID)throw Error('Set the public Reown project ID in config.js first.');await import('./walletconnect.js');provider=await window.RightfulWalletConnect.connect();}
  else{provider=window.ethereum;if(!provider)throw Error('No browser wallet detected. Use WalletConnect.');await provider.request({method:'eth_requestAccounts'});}
  if(!provider||typeof provider.request!=='function')throw Error('Wallet connection was not completed. Please reconnect.');
  const accounts=await provider.request({method:'eth_accounts'});
  if(!accounts?.length)throw Error('No connected account');
  const chain=await provider.request({method:'eth_chainId'});
  connected=ethers.getAddress(accounts[0]);walletProvider=provider;wc=useWC;walletChain=BigInt(chain).toString();
  $('read').disabled=true;$('wallet').value=connected;renderWalletStatus();$('disconnect').disabled=false;$('addToken').disabled=!CONFIG.token;
  const changed=()=>{if(walletProvider===provider&&!disconnecting)clearConnection();};
  for(const event of ['accountsChanged','chainChanged','disconnect'])provider.on?.(event,changed);
  detachWallet=()=>{for(const event of ['accountsChanged','chainChanged','disconnect'])provider.removeListener?.(event,changed);};
  window.RTFLAnalytics?.track('wallet_connected');await lookup();
 }catch(e){clearConnection();$('status').textContent=msg(e);}
 finally{connecting=false;renderWalletStatus();$('read').disabled=busy||!!connected;$('connect').disabled=$('wc').disabled=false;}
}
function clearConnection(){
 connectionGeneration++;
 const detach=detachWallet;detachWallet=()=>{};walletProvider=null;connected='';walletChain='';wc=false;lastWallet='';
 $('validate').disabled=true;$('tokenStatus').textContent='';$('tokenMessage').textContent='';
 try{detach();}catch{}
 $('read').disabled=busy||connecting||disconnecting;resetMint();renderWalletStatus();$('disconnect').disabled=true;$('addToken').disabled=true;
}
async function addToken(){try{if(!walletProvider||!CONFIG.token)throw Error('Connect wallet and configure token first');const raw=walletProvider;await identity((method,params)=>raw.request({method,params}));const token=ethers.getAddress(CONFIG.token);await withRpc(async p=>{const c=new ethers.Contract(token,tokenABI,p);if(await c.symbol()!==CONFIG.symbol||Number(await c.decimals())!==CONFIG.decimals)throw Error('Token metadata mismatch');});if(walletProvider!==raw)throw Error('Wallet changed; reconnect first');const ok=await raw.request({method:'wallet_watchAsset',params:{type:'ERC20',options:{address:token,symbol:CONFIG.symbol,decimals:CONFIG.decimals}}});$('tokenMessage').textContent=ok?'Wallet accepted token import.':'Token import not confirmed.';}catch(e){$('tokenMessage').textContent=msg(e)+' — use manual import if unsupported.';}}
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
  const i=ages.reduce((best,age,i)=>age<ages[best]?i:best,0);
  if(ages[i]>=60){tab?.close();status.textContent='Check later. Explorers are behind.';return;}
  const chosen=candidates[i];const url=chosen.url+chosen.addressPath.replace('{address}',encodeURIComponent(w));
  status.textContent=chosen.type==='phantom'?'Remember to click the Tokens tab in the explorer to see RTFL.':'Find RTFL in this wallet’s explorer token holdings.';
  if(tab&&!tab.closed)tab.location.replace(url);
  status.append(document.createTextNode(' '));link(status,'Open explorer ↗',url);
 }catch(e){tab?.close();if(lastWallet===w)status.textContent='Check later. Explorers are behind.';}
 finally{button.disabled=!lastWallet||!CONFIG.token;}
}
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
  $('validate').disabled=true; $('tokenStatus').textContent=''; $('tokenMessage').textContent=''; $('status').textContent='';
  $('connect').disabled=false; $('wc').disabled=false;
  if(warning)$('status').textContent=warning;
 }
};$('addToken').onclick=addToken;$('copyToken').onclick=async()=>{try{await navigator.clipboard.writeText(CONFIG.token);$('tokenMessage').textContent='Address copied.';}catch(e){$('tokenMessage').textContent=CONFIG.token;}};$('validate').onclick=validate;$('check').onclick=async()=>{try{await withRpc(p=>p.getBlockNumber());}catch(e){$('status').textContent=msg(e);}};
(async()=>{try{await loadNetwork();$('copyToken').disabled=!CONFIG.token;$('tokenStatus').textContent='';await withRpc(p=>p.getBlockNumber());}catch(e){$('status').textContent=msg(e);}})();

// Direct minting only. Never retry a transaction automatically across RPCs.
$('mintButton').onclick=async()=>{
 if(busy||mintInProgress||!walletProvider||connected!==lastWallet||mintRemaining===null)return;
 const raw=walletProvider,w=connected; let hash='', submitted=false;
 mintInProgress=true; busy=true; updateMint(); $('mintButton').classList.add('mint-processing'); $('mintButton').textContent='Minting RTFL…'; $('mintButton').setAttribute('aria-busy','true'); $('mintStatus').textContent='Checking mint eligibility…'; $('read').disabled=true; $('connect').disabled=true; $('wc').disabled=true; $('disconnect').disabled=true;
 try{
  const amount=selectedMintAmount();
  if(amount<=0n||amount>mintRemaining)throw Error('Invalid mint amount');
  await identity((method,params)=>raw.request({method,params}));
  const provider=new ethers.BrowserProvider(raw);
  const signer=await provider.getSigner(w);
  const token=new ethers.Contract(CONFIG.token,tokenABI,provider);
  const registry=new ethers.Contract(CONFIG.registry,primaryABI,provider);
  const provisional=new ethers.Contract(CONFIG.provisional,perABI,provider);
  const minter=new ethers.Contract(CONFIG.minter,minterABI,signer);
  if(await token.symbol()!==CONFIG.symbol||Number(await token.decimals())!==18||!await token.mintingLocked()||!await registry.registryLocked()||!await provisional.registryLocked())throw Error('Production contract checks failed');
  const [rights,minted,remaining]=await Promise.all([registry.getRights(w),minter.getMintedRights(w),minter.getRemainingRights(w)]);
  if(minted+remaining!==rights||amount>remaining)throw Error('Rights changed or mismatch; refresh lookup');
  if($('sponsored').checked){
   if(!CONFIG.sponsorUrl)throw Error('Sponsor URL not configured');
   const nonce=await minter.nonces(w),deadline=BigInt(Math.floor(Date.now()/1000)+300);
   $('mintStatus').textContent='Sign your mint authorization. Gas paid by ';link($('mintStatus'),'Project Redbird','whitepaper.html');$('mintStatus').append('.');
   const signature=await signer.signTypedData({name:'Rightful Rights Minter',version:'1',chainId:1404,verifyingContract:CONFIG.minter},{Claim:[{name:'wallet',type:'address'},{name:'amount',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},{wallet:w,amount,nonce,deadline});
   submitted=true;
   $('mintStatus').textContent='Submitting sponsored mint and waiting for confirmation…';
   const response=await fetch(CONFIG.sponsorUrl.replace(/\/$/,'')+'/mint',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({wallet:w,amount:String(amount),deadline:String(deadline),signature})});
   const result=await response.json();hash=result.hash||'';
   if(!response.ok||!result.ok)throw Error(result.error||'Sponsor rejected request');
   const receipt=await provider.getTransactionReceipt(hash);
   if(!receipt||receipt.status!==1||receipt.to.toLowerCase()!==CONFIG.minter.toLowerCase())throw Error('Check sponsored transaction on explorer');
   busy=false;await lookup();mintTransactionStatus('Sponsored mint confirmed: '+fmt(amount)+' RTFL · ',hash);window.dispatchEvent(new Event('rtfl-minted'));return;
  }
  await minter.claim.staticCall(amount);
  const gas=await minter.claim.estimateGas(amount);
  const fees=await provider.getFeeData();
  const price=fees.maxFeePerGas??fees.gasPrice;
  if(price===null)throw Error('Cannot estimate gas price');
  if(await provider.getBalance(w)<gas*price)throw Error('Insufficient BDAG for estimated gas');
  await identity((method,params)=>raw.request({method,params}));
  const accounts=await raw.request({method:'eth_accounts'});
  if(walletProvider!==raw||!accounts.length||ethers.getAddress(accounts[0])!==w||connected!==w)throw Error('Wallet changed');
  $('mintStatus').textContent='Confirm mint in your wallet. Estimated gas cost: '+ethers.formatEther(gas*price)+' BDAG.';
  submitted=true;
  const tx=await minter.claim(amount); hash=tx.hash;
  mintTransactionStatus('Submitted: ',hash,' — waiting for confirmation.');
  const receipt=await tx.wait(1,120000);
  if(!receipt||receipt.status!==1)throw Error('Mint not confirmed');
  busy=false; await lookup();
  mintTransactionStatus('Mint confirmed: '+fmt(amount)+' RTFL · ',hash);window.dispatchEvent(new Event('rtfl-minted'));
 }catch(e){
  window.RTFLAnalytics?.track('mint_unconfirmed');
  if(hash)mintTransactionStatus('Transaction ',hash,' — '+msg(e));
  else $('mintStatus').textContent=(submitted?'Submission attempted — check wallet history before retrying. ':'')+msg(e);
  if(submitted){mintRemaining=null;$('mintRights').textContent='Refresh Rights and check wallet history before another mint.';}
 }finally{mintInProgress=false;$('mintButton').classList.remove('mint-processing');$('mintButton').textContent='Mint RTFL';$('mintButton').removeAttribute('aria-busy');busy=false;$('read').disabled=!!connected;$('connect').disabled=false;$('wc').disabled=false;$('disconnect').disabled=!connected;const status=Array.from($('mintStatus').childNodes);updateMint();$('mintStatus').replaceChildren(...status);}
};
