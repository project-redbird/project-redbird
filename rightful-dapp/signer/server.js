require('dotenv').config();
const express=require('express'),cors=require('cors'),{ethers}=require('ethers');
const app=express(); app.disable('x-powered-by');
const origins=new Set((process.env.FRONTEND_ORIGINS||'http://localhost:8000').split(',').map(x=>x.trim()));
app.use(cors({origin:(o,cb)=>cb(null,!o||origins.has(o))}));
app.use(express.json({limit:'12kb'}));
const provider=new ethers.JsonRpcProvider(process.env.RPC_URL||'https://rpc.community.bdag-us.org');
const wallet=new ethers.Wallet(process.env.RELAYER_PRIVATE_KEY,provider);
const address='0x7c23ce8742ec4e776c01ed158a70047a6a157fdb';
const token='0x5d767a32e1d9ebdf5a6c016c185b1931aad392d2';
const minter=new ethers.Contract(address,['function token() view returns(address)','function registry() view returns(address)','function nonces(address) view returns(uint256)','function getRemainingRights(address) view returns(uint256)','function claimFor(address,uint256,uint256,bytes)','event RightsClaimed(address indexed wallet,address indexed submitter,uint256 amount,uint256 cumulativeMinted)'],wallet);
const cap=ethers.parseUnits(process.env.MAX_FEE_GWEI||'10',9),budget=ethers.parseEther(process.env.SESSION_BUDGET_BDAG||'0.1');
let spent=0n,busy=false,halted=false;
async function identity(){const [n,b,t,r]=await Promise.all([provider.getNetwork(),provider.getBlock(316002),minter.token(),minter.registry()]);if(n.chainId!==1404n||b?.hash!=='0xcd4d2568e9cba6725329e8cf6d96217ace7acb03d71d9b519c8b2560bb6bb781'||t.toLowerCase()!==token||r.toLowerCase()!=='0x652bd19c8db52c22fdab02a6b7c35c88369ae1b6')throw Error('Network identity mismatch');}
app.get('/health',async(req,res)=>{try{await identity();res.json({ok:!halted,sponsor:wallet.address,chainId:1404,minter:address});}catch{res.status(503).json({ok:false});}});
app.post('/mint',async(req,res)=>{
 if(process.env.SPONSOR_ENABLED!=='true'||halted)return res.status(503).json({error:'Sponsorship unavailable'});
 if(busy)return res.status(429).json({error:'Sponsor busy; try later'});
 busy=true;let hash='',attempted=false;
 try{
 const {wallet:w,amount,deadline,signature}=req.body||{};
 if(!ethers.isAddress(w)||typeof amount!=='string'||!/^\d{1,30}$/.test(amount)||typeof deadline!=='string'||!/^\d{1,12}$/.test(deadline)||typeof signature!=='string'||!/^0x(?:[a-fA-F0-9]{2}){1,4096}$/.test(signature))throw Error('Invalid request');
 const a=BigInt(amount),d=BigInt(deadline),now=BigInt(Math.floor(Date.now()/1000));
 if(a<=0n||d<now||d>now+600n)throw Error('Invalid amount or deadline');
 await identity();if(a>await minter.getRemainingRights(w))throw Error('Exceeds remaining Rights');
 await minter.claimFor.staticCall(w,a,d,signature);
 const gas=(await minter.claimFor.estimateGas(w,a,d,signature))*125n/100n;
 const fee=await provider.getFeeData(),price=fee.gasPrice;
 if(!price||price>cap||gas>500000n)throw Error('Gas policy limit');
 const cost=gas*price;if(spent+cost>budget||await provider.getBalance(wallet.address)<cost)throw Error('Sponsor budget unavailable');
 spent+=cost;attempted=true;
 const tx=await minter.claimFor(w,a,d,signature,{gasLimit:gas,gasPrice:price});hash=tx.hash;
 const receipt=await tx.wait(1,120000);if(!receipt||receipt.status!==1)throw Error('Not confirmed');
 const event=receipt.logs.filter(l=>l.address.toLowerCase()===address).map(l=>{try{return minter.interface.parseLog(l)}catch{return null}}).find(l=>l?.name==='RightsClaimed'&&l.args.wallet.toLowerCase()===w.toLowerCase()&&l.args.amount===a);
 if(!event)throw Error('Missing mint event');res.json({ok:true,hash,amount:a.toString()});
 }catch(e){if(attempted)halted=true;res.status(attempted?503:400).json({error:attempted?'Submission uncertain; check chain before retrying':(e.shortMessage||e.message||'Rejected').slice(0,200),hash,attempted});}finally{busy=false;}
});
app.listen(process.env.PORT||3000,()=>console.log('Rightful sponsor listening',wallet.address));
