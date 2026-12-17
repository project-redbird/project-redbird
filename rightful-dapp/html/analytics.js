(()=>{try{
 const endpoint='https://rightful-analytics.onrender.com/event';
 let session;try{session=sessionStorage.getItem('rtfl_analytics_session');if(!session){session=crypto.randomUUID();sessionStorage.setItem('rtfl_analytics_session',session);}}catch{session=crypto.randomUUID();}
 const q=new URLSearchParams(location.search);
 // Separate testing sessions from public sessions; retain attribution per tab.
 let admin=q.has('admin')&&q.get('admin')!=='off';
 try{const previous=sessionStorage.getItem('rtfl_analytics_admin')==='true';if(!q.has('admin'))admin=previous;
 if(admin!==previous){session=crypto.randomUUID();sessionStorage.setItem('rtfl_analytics_session',session);sessionStorage.removeItem('rtfl_analytics_source');sessionStorage.removeItem('rtfl_analytics_campaign');}
 sessionStorage.setItem('rtfl_analytics_admin',String(admin));

 }catch{}
 let referrer='';try{referrer=new URL(document.referrer).hostname;}catch{}
 const base={session,referrer,admin,device:matchMedia('(pointer:coarse)').matches?'mobile':'desktop'};
 function track(event,sourceOverride,details){try{const body=JSON.stringify({...base,event,...(details?{attemptId:details.attemptId,mintMode:details.mintMode,walletMethod:details.walletMethod,mintStage:details.mintStage,errorCode:details.errorCode}:{}),...(sourceOverride?{source:sourceOverride}:{})});if(!navigator.sendBeacon?.(endpoint,new Blob([body],{type:'text/plain'})))fetch(endpoint,{method:'POST',body,keepalive:true,credentials:'omit'}).catch(()=>{});}catch{}}
 window.RTFLAnalytics={track};track('page_visit');
 document.addEventListener('click',e=>{const el=e.target.closest('a,button');if(!el)return;const ids={connect:'browser_wallet_click',wc:'walletconnect_click',validate:'explorer_click'};let event=ids[el.id];if(el.tagName==='A'){const h=el.getAttribute('href')||'';if(h==='whitepaper.html')event='whitepaper_click';else if(h.startsWith('https://t.me/'))event='join_click';else if(h.startsWith('https://github.com/'))event='github_click';else if(h==='#faq')event='faq_click';else if(h.startsWith('https://explorer.'))event='explorer_click';}if(event==='whitepaper_click'&&el.closest('#mintStatus'))event='mint_whitepaper_click';if(event)track(event);},true);
 // Mint clicks, stage events and receipt-confirmed success are recorded in app.js.
}catch{}})();
