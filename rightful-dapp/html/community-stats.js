(() => {
  const el = id => document.getElementById(id);
  const fmt = n => { const t = (n + 50000000000000000n)/100000000000000000n; return (t/10n).toLocaleString('en-US')+'.'+t%10n; };
  const rpc = 'https://rpc.community.bdag-us.org';
  const explorer = 'https://explorer.east.bdag-us.org';
  const regABI = ['function totalRights() view returns(uint256)','function registryLocked() view returns(bool)'];
  const provisionalABI = ['function recordCount() view returns(uint256)','function registryLocked() view returns(bool)','function getRecord(bytes32) view returns(tuple(bytes32 id,address original,address replacement,bool amountKnown,uint256 candidateWei))','event CandidateAdded(bytes32 indexed id,address indexed original,address indexed replacement)'];
  let running = false, historical = null;
  async function provisionalTotal(p, blockTag) {
    const q = new ethers.Contract(CONFIG.provisional, provisionalABI, p);
    const [count,locked] = await Promise.all([q.recordCount({blockTag}),q.registryLocked({blockTag})]);
    if (!locked) throw Error('Provisional registry not locked');
    const ids = new Set();
    const filter = q.filters.CandidateAdded();
    // Scan backward from the current block; stop only after matching the on-chain count.
    let end = blockTag, span = 100000;
    while (end >= CONFIG.forkBlock && BigInt(ids.size) < count) {
      const start = Math.max(CONFIG.forkBlock,end-span+1);
      let logs;
      try { logs = await q.queryFilter(filter,start,end); }
      catch(e) { if(span<=1000) throw e; span=Math.max(1000,Math.floor(span/2)); continue; }
      for(const log of logs) ids.add(log.args.id);
      end=start-1;
    }
    if(BigInt(ids.size)!==count) throw Error('Provisional record count mismatch');
    const all=[...ids]; let sum=0n, unknown=0;
    for(let i=0;i<all.length;i+=8){
      const rows=await Promise.all(all.slice(i,i+8).map(id=>q.getRecord(id,{blockTag})));
      for(const r of rows){if(r.amountKnown)sum+=r.candidateWei;else unknown++;}
    }
    return {sum,unknown};
  }
  async function chainStats(){
    await identity((m,a)=>request(rpc,m,a));
    const p=new ethers.JsonRpcProvider(rpc,1404,{staticNetwork:true,batchMaxCount:1});
    try{
      const blockTag=await p.getBlockNumber();
      const token=new ethers.Contract(CONFIG.token,['function totalSupply() view returns(uint256)'],p);
      try{el('communityMinted').textContent=fmt(await token.totalSupply({blockTag}));}catch{el('communityMinted').textContent='Unavailable';}
      if(!historical){
        const reg=new ethers.Contract(CONFIG.registry,regABI,p);
        if(!await reg.registryLocked({blockTag}))throw Error('Primary registry not locked');
        const confirmed=await reg.totalRights({blockTag});
        const provisional=await provisionalTotal(p,blockTag);
        historical={total:confirmed+provisional.sum,unknown:provisional.unknown};
      }
      el('communityUnclaimed').textContent=fmt(historical.total);
      el('communityNote').textContent='Historical total includes known provisional candidates; '+historical.unknown+' unknown-amount candidates excluded. Minting does not reduce this historical total.';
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
      chainStats().catch(e=>{if(!historical)el('communityUnclaimed').textContent='Unavailable';if(el('communityMinted').textContent==='Loading…')el('communityMinted').textContent='Unavailable';el('communityNote').textContent='Contract statistics unavailable: '+(e.shortMessage||e.message);}),
      mintedWallets().catch(()=>{el('communityWallets').textContent='Unavailable';})
    ]);}finally{running=false;}
  }
  refresh();setInterval(refresh,60000); window.addEventListener("rtfl-minted",refresh);
})();
