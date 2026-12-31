require('dotenv').config();
const express=require('express'),cors=require('cors'),{ethers}=require('ethers');
const {createSponsor}=require('./sponsor-engine');
const app=express();app.disable('x-powered-by');
const origins=new Set((process.env.FRONTEND_ORIGINS||'http://localhost:8000').split(',').map(x=>x.trim()));
app.use(cors({origin:(o,cb)=>cb(null,!o||origins.has(o))}));
app.use(express.json({limit:'12kb'}));
const rpc=new ethers.FetchRequest(process.env.RPC_URL||'https://rpc.community.bdag-us.org');
rpc.timeout=12000;
const provider=new ethers.JsonRpcProvider(rpc);
const wallet=new ethers.Wallet(process.env.RELAYER_PRIVATE_KEY,provider);
const address='0x7c23ce8742ec4e776c01ed158a70047a6a157fdb';
const token='0x5d767a32e1d9ebdf5a6c016c185b1931aad392d2';
const minter=new ethers.Contract(address,['function token() view returns(address)','function registry() view returns(address)','function nonces(address) view returns(uint256)','function getRemainingRights(address) view returns(uint256)','function claimFor(address,uint256,uint256,bytes)','event RightsClaimed(address indexed wallet,address indexed submitter,uint256 amount,uint256 cumulativeMinted)'],wallet);
const cap=ethers.parseUnits(process.env.MAX_FEE_GWEI||'10',9),budget=ethers.parseEther(process.env.SESSION_BUDGET_BDAG||'0.1');
async function identity(){
 const [n,b,t,r]=await Promise.all([provider.getNetwork(),provider.getBlock(316002),minter.token(),minter.registry()]);
 if(n.chainId!==1404n||b?.hash!=='0xcd4d2568e9cba6725329e8cf6d96217ace7acb03d71d9b519c8b2560bb6bb781'||t.toLowerCase()!==token||r.toLowerCase()!=='0x652bd19c8db52c22fdab02a6b7c35c88369ae1b6')throw Object.assign(Error('Network identity mismatch'),{code:'NETWORK_IDENTITY_MISMATCH'});
}
const log=entry=>console.log(JSON.stringify({component:'rightful-sponsor',...entry}));
async function state(){
 // Ask the RPC directly for fresh nonce state, not an ethers cached value.
 const [latest,pending,head]=await Promise.all([
  provider.send('eth_getTransactionCount',[wallet.address,'latest']),
  provider.send('eth_getTransactionCount',[wallet.address,'pending']),
  provider.send('eth_getBlockByNumber',['latest',false])
 ]);
 const l=Number(BigInt(latest)),p=Number(BigInt(pending));
 if(!Number.isSafeInteger(l)||!Number.isSafeInteger(p)||l<0||p<l||!head?.number||!head?.timestamp)throw Error('Invalid nonce or head');
 return {latest:l,pending:p,block:BigInt(head.number),timestamp:BigInt(head.timestamp)};
}
function verifyReceipt(receipt,p){
 if(receipt.hash?.toLowerCase()!==p.hash.toLowerCase()||receipt.from?.toLowerCase()!==wallet.address.toLowerCase()||receipt.to?.toLowerCase()!==address)return 'sponsor_receipt_mismatch';
 if(receipt.status===0)return 'sponsor_tx_reverted';
 if(receipt.status!==1)return 'sponsor_receipt_mismatch';
 const event=receipt.logs.filter(l=>l.address.toLowerCase()===address).map(l=>{try{return minter.interface.parseLog(l)}catch{return null}}).find(l=>l?.name==='RightsClaimed'&&l.args.wallet.toLowerCase()===p.wallet.toLowerCase()&&l.args.amount===p.amount);
 return event?'confirmed':'sponsor_receipt_mismatch';
}
const sponsor=createSponsor({
 enabled:()=>process.env.SPONSOR_ENABLED==='true',cap,budget,log,
 chain:{
  identity,state,verifyReceipt,isAddress:w=>typeof w==='string'&&ethers.isAddress(w),
  remaining:w=>minter.getRemainingRights(w),
  simulate:(...args)=>minter.claimFor.staticCall(...args),
  estimate:(...args)=>minter.claimFor.estimateGas(...args),
  gasPrice:async()=> (await provider.getFeeData()).gasPrice,
  balance:()=>provider.getBalance(wallet.address),
  sign:async(w,a,d,sig,gas,price,nonce)=>{
   const tx=await minter.claimFor.populateTransaction(w,a,d,sig);
   const raw=await wallet.signTransaction({to:address,data:tx.data,chainId:1404,nonce,gasLimit:gas,gasPrice:price,type:0,value:0n});
   return {raw,hash:ethers.keccak256(raw)};
  },
  broadcast:async(raw,hash)=>{
   const returned=await provider.send('eth_sendRawTransaction',[raw]);
   if(typeof returned!=='string'||returned.toLowerCase()!==hash.toLowerCase())throw Error('Broadcast hash mismatch');
  },
  receipt:hash=>provider.getTransactionReceipt(hash),
  transaction:hash=>provider.getTransaction(hash)
 }
});
app.get('/health',async(req,res)=>{
 res.set('Cache-Control','no-store');
 try{
  await identity();
  const {ok,state,code,busy,recovering,pendingHash,pendingNonce,lastError}=sponsor.status();
  // An operational recovery state is not a crashed HTTP service.
  res.json({ok,state,code,busy,recovering,pendingHash,pendingNonce,lastError,sponsor:wallet.address,chainId:1404,minter:address});
 }catch(e){
  const code=e?.code==='NETWORK_IDENTITY_MISMATCH'?'sponsor_network_mismatch':'sponsor_rpc_failure';
  log({event:'health_error',code,stage:'identity'});
  res.status(503).json({ok:false,state:'unavailable',code});
 }
});
app.post('/mint',async(req,res)=>{
 const result=await sponsor.mint(req.body);
 res.status(result.status).json(result.body);
});
setInterval(()=>{sponsor.tick().catch(()=>log({event:'sponsor_error',code:'sponsor_internal_error',stage:'recovery'}));},10000).unref();
app.listen(process.env.PORT||3000,()=>console.log('Rightful sponsor listening',wallet.address));
