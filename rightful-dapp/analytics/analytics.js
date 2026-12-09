(()=>{try{
 const endpoint='https://rightful-analytics.onrender.com/event';
 let session;try{session=sessionStorage.getItem('rtfl_analytics_session');if(!session){session=crypto.randomUUID();sessionStorage.setItem('rtfl_analytics_session',session);}}catch{session=crypto.randomUUID();}
 const q=new URLSearchParams(location.search);const tag=k=>{const v=q.get(k)||'';return /^[a-zA-Z0-9_-]{1,64}$/.test(v)?v:'';};
 let referrer='';try{referrer=new URL(document.referrer).hostname;}catch{}
 const base={session,referrer,source:tag('utm_source'),campaign:tag('utm_campaign'),device:matchMedia('(pointer:coarse)').matches?'mobile':'desktop'};
 function track(event,sourceOverride){try{const body=JSON.stringify({...base,event,...(sourceOverride?{source:sourceOverride}:{})});if(!navigator.sendBeacon?.(endpoint,new Blob([body],{type:'text/plain'})))fetch(endpoint,{method:'POST',body,keepalive:true,credentials:'omit'}).catch(()=>{});}catch{}}
 window.RTFLAnalytics={track};track('page_visit');
 document.addEventListener('click',e=>{const el=e.target.closest('a,button');if(!el)return;const ids={connect:'browser_wallet_click',wc:'walletconnect_click',mintButton:'mint_click',validate:'explorer_click'};let event=ids[el.id];if(el.tagName==='A'){const h=el.getAttribute('href')||'';if(h==='whitepaper.html')event='whitepaper_click';else if(h.startsWith('https://t.me/'))event='join_click';else if(h.startsWith('https://github.com/'))event='github_click';else if(h==='#faq')event='faq_click';else if(h.startsWith('https://explorer.'))event='explorer_click';}if(event)track(event,event==='whitepaper_click'&&el.closest('#mintStatus')?'mint_message':undefined);},true);
 window.addEventListener('rtfl-minted',()=>track('mint_success'));
}catch{}})();
