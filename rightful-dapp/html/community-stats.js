(() => {
  const el = id => document.getElementById(id);
  const fmt = n => { const t = (n + 50000000000000000n)/100000000000000000n; return (t/10n).toLocaleString('en-US')+'.'+t%10n; };
  let running = false;
  el('communityUnclaimed').textContent='99,071,051,803.9';
  el('communityNote').textContent='Fixed historical total includes known provisional entitlements. Minting does not reduce this total.';
  async function chainStats(){
    const value=await withRpc(p=>new ethers.Contract(CONFIG.token,['function totalSupply() view returns(uint256)'],p).totalSupply());
    el('communityMinted').textContent=fmt(value);
  }
  async function holdingWallets(){
    await loadNetwork();
    const explorer=explorers.find(e=>e.type==='phantom')?.url;
    if(!explorer)throw Error('No enabled Phantom explorer');
    const r=await fetch(explorer+'/api/evm/address/'+encodeURIComponent(CONFIG.token.toLowerCase())+'?limit=1',{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error('Explorer HTTP '+r.status);
    const j=await r.json();
    const raw=j.contract?.token_holders;
    if(!(typeof raw==='number'||(typeof raw==='string'&&/^\d+$/.test(raw))))throw Error('Missing holder count');
    const count=Number(raw);
    if(!Number.isSafeInteger(count)||count<0)throw Error('Invalid holder count');
    el('communityWallets').textContent=count.toLocaleString('en-US');
  }
  async function refresh(){
    if(running)return;running=true;
    try{await Promise.allSettled([
      chainStats().catch(()=>{el('communityMinted').textContent='Unavailable';}),
      holdingWallets().catch(()=>{el('communityWallets').textContent='Unavailable';})
    ]);}finally{running=false;}
  }
  refresh();setInterval(refresh,60000); window.addEventListener("rtfl-minted",refresh);
})();
