(() => {
  const el = id => document.getElementById(id);
  const fmt = n => { const t = (n + 50000000000000000n)/100000000000000000n; return (t/10n).toLocaleString('en-US')+'.'+t%10n; };
  const rpc = 'https://rpc.community.bdag-us.org';
  const explorer = 'https://explorer.east.bdag-us.org';
  let running = false;
  el('communityUnclaimed').textContent='99,071,051,803.9';
  el('communityNote').textContent='Fixed historical total includes known provisional entitlements. Minting does not reduce this total.';
  async function chainStats(){
    await identity((m,a)=>request(rpc,m,a));
    const p=new ethers.JsonRpcProvider(rpc,1404,{staticNetwork:true,batchMaxCount:1});
    try{
      const token=new ethers.Contract(CONFIG.token,['function totalSupply() view returns(uint256)'],p);
      el('communityMinted').textContent=fmt(await token.totalSupply());
    }finally{p.destroy();}
  }
  async function mintedWallets(){
    const wallets=new Set(), seen=new Set();
    const base=explorer+'/api/v2/tokens/'+encodeURIComponent(CONFIG.token)+'/transfers';
    let params=new URLSearchParams();
    do {
      const key=params.toString(); if(seen.has(key))throw Error('Repeated explorer page'); seen.add(key);
      const r=await fetch(base+(key?'?'+key:''),{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error('Explorer HTTP '+r.status);
      const j=await r.json(); if(!Array.isArray(j.items))throw Error('Invalid transfer response');
      for(const t of j.items){
        const from=t.from?.hash, to=t.to?.hash;
        if(typeof from!=='string'||typeof to!=='string')throw Error('Missing transfer address');
        if(from.toLowerCase()===ethers.ZeroAddress && to.toLowerCase()!==ethers.ZeroAddress && BigInt(t.total?.value??'0')>0n)wallets.add(to.toLowerCase());
      }
      params=j.next_page_params?new URLSearchParams(j.next_page_params):null;
    }while(params);
    el('communityWallets').textContent=wallets.size.toLocaleString('en-US');
  }
  async function refresh(){
    if(running)return;running=true;
    try{await Promise.allSettled([
      chainStats().catch(()=>{el('communityMinted').textContent='Unavailable';}),
      mintedWallets().catch(()=>{el('communityWallets').textContent='Unavailable';})
    ]);}finally{running=false;}
  }
  refresh();setInterval(refresh,60000); window.addEventListener("rtfl-minted",refresh);
})();
