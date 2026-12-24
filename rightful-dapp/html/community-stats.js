(() => {
  const el = id => document.getElementById(id);
  const fmt = n => { const t = (n + 50000000000000000n)/100000000000000000n; return (t/10n).toLocaleString('en-US')+'.'+t%10n; };
  el('communityUnclaimed').textContent='99,071,051,803.9';
  el('communityNote').textContent='Fixed historical total includes known provisional entitlements. Minting does not reduce this total.';

  // Keep the existing, independent totalSupply read.
  let supplyRunning=false, supplyQueued=false;
  async function chainStats(){
    if(supplyRunning){supplyQueued=true;return;}
    supplyRunning=true;
    try{
      const value=await withRpc(p=>new ethers.Contract(CONFIG.token,['function totalSupply() view returns(uint256)'],p).totalSupply());
      el('communityMinted').textContent=fmt(value);
    }catch(_){el('communityMinted').textContent='Unavailable';}
    finally{
      supplyRunning=false;
      if(supplyQueued){supplyQueued=false;void chainStats();}
    }
  }

  // Wallet count is now computed once by the analytics service. This GET
  // contains no wallet address, session ID, transaction hash or mint feedback.
  const COUNT_URL='https://rightful-analytics.onrender.com/mint-wallet-count';
  let verifiedCount=null, verifiedBlock=null, optimistic=0, mintVersion=0, countRunning=false;

  function showCount(){
    if(verifiedCount===null)return;
    const field=el('communityWallets');
    field.textContent=(verifiedCount+optimistic).toLocaleString('en-US');
    field.title='Distinct wallets that have successfully minted RTFL through block '+
      verifiedBlock.toLocaleString('en-US')+'. This is not a count of current token holders.';
    if(optimistic)field.title+=' Includes a local provisional increment until the next verified refresh.';
  }

  async function fallbackSeed(){
    if(verifiedCount!==null)return;
    try{
      const r=await fetch('rtfl_mint_seed.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Error('Mint seed unavailable');
      const seed=await r.json();
      if(seed.version!==1||seed.chain_id!==Number(CONFIG.chainId)||
        seed.token?.toLowerCase()!==CONFIG.token.toLowerCase()||!Array.isArray(seed.wallets)||
        !Number.isSafeInteger(seed.block_number)||seed.block_number<CONFIG.forkBlock)
        throw Error('Invalid RTFL mint seed');
      if(verifiedCount===null){
        verifiedCount=new Set(seed.wallets.map(w=>w.toLowerCase())).size;
        verifiedBlock=seed.block_number;
        showCount();
      }
    }catch(_){
      if(verifiedCount===null)el('communityWallets').textContent='Unavailable';
    }
  }

  async function refreshWalletCount(){
    if(countRunning)return;
    countRunning=true;
    const version=mintVersion;
    try{
      const r=await fetch(COUNT_URL,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
      if(!r.ok)throw Error('Verified wallet count unavailable');
      const data=await r.json();
      if(!Number.isSafeInteger(data.wallet_count)||data.wallet_count<0||
        !Number.isSafeInteger(data.block_number)||data.block_number<CONFIG.forkBlock)
        throw Error('Invalid wallet count');
      // A request started before a local mint must not immediately undo it.
      if(version!==mintVersion && verifiedCount!==null)return;
      verifiedCount=data.wallet_count;
      verifiedBlock=data.block_number;
      if(version===mintVersion)optimistic=0;
      showCount();
    }catch(err){
      // Preserve the last number; a seed fallback is only for first load.
      await fallbackSeed();
      console.warn('RTFL wallet count refresh:',err?.message||err);
    }finally{countRunning=false;}
  }

  window.addEventListener('rtfl-minted',()=>{
    // Exact requested UX: instantly +1 in this page only after a confirmed
    // mint. No API write, no wallet/tx lookup, and no persistent local delta.
    // A repeat mint can temporarily overcount; the next successful
    // scheduled GET replaces this provisional display with the chain count.
    mintVersion++;
    optimistic++;
    showCount();
  });
  // Keep the usual totalSupply refresh after the existing entitlement lookup.
  window.addEventListener('rtfl-mint-refresh',()=>void chainStats());

  function refresh(){void chainStats();void refreshWalletCount();}
  refresh();
  setInterval(refresh,60000);
})();
