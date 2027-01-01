/* Kroki testu w symulatorze (wstrzykiwane tylko w teście, nie trafiają do aplikacji) */
(function(){
const E=[];addEventListener('error',e=>E.push(String(e.message)+' '+(e.filename||'').slice(-20)+':'+e.lineno));addEventListener('unhandledrejection',e=>E.push('rej '+String(e.reason&&e.reason.message||e.reason)));
const w=ms=>new Promise(r=>setTimeout(r,ms)),vis=e=>e.offsetHeight>0;
const go=v=>document.querySelector(`#menu [data-v=${v}]`).click();
const bt=re=>{const b=[...document.querySelectorAll('button,summary')].find(e=>vis(e)&&re.test(e.textContent.trim()));if(!b)throw new Error('brak przycisku '+re);b.click()};
const wp=(sel,t)=>{const i=[...document.querySelectorAll(sel)].find(vis);i.value=t;i.dispatchEvent(new Event('input',{bubbles:true}))};
const druk=async re=>{go('dr');await w(900);bt(re)};
const T={tar:async()=>{},
det:async()=>{wp('#q','czerwonym');await w(600);[...document.querySelectorAll('.more')].filter(e=>vis(e)&&/sygnalizator/.test((e.closest('article,li,.card,button,section')||{}).innerText||''))[0].click()},
kalk:async()=>{go('pom');await w(500);document.querySelector('[data-go=pm-v]').click();await w(500);wp('input[placeholder*="87"]','87')},
zn:async()=>go('zn'),
dr:async()=>{go('dr');await w(500);wp('input[placeholder*="protokół"]','przesłuchania')},
kre:async()=>{go('kre');await w(500);bt(/^\W*Kierujący/)},
pol:async()=>{go('sl');await w(500);bt(/^\W*Policja/)},
eur:async()=>go('eur'),lock:async()=>{location.hash='lock'},plany:async()=>{location.hash='lock';await w(600);document.getElementById('slPlans').scrollIntoView({block:'center'})},blok:async()=>go('kre'),info:async()=>{go('info');await w(600);document.getElementById('prTrial').scrollIntoView({block:'center'})},set:async()=>go('set'),
pokaz:()=>druk(/^Pokaż/),drukuj:()=>druk(/^Drukuj/),pobierz:()=>druk(/^(Pobierz|PDF)/)};
addEventListener('load',async()=>{
 const R={krok:window.TFT};const nat=(p,m,o)=>Promise.race([Capacitor.nativePromise(p,m,o||{}),w(8000).then(()=>{throw new Error('timeout')})]);
 await w(5500);
 const st=document.createElement('style');st.textContent='#upd,#komD,#splash,#nov,.kdot::after,.kdot::before,#komBadge,#slPrev{display:none!important}';document.head.append(st);
 try{await T[window.TFT]()}catch(e){R.blad=String(e.message||e)}
 await w(2500);if(document.activeElement)document.activeElement.blur();
 const v=document.querySelector('.view.on,.view.act')||[...document.querySelectorAll('.view')].find(vis);
 R.widok=v&&v.id;R.pro=window.proOpen&&proOpen();R.ios=window.TF_IOS;
 R.sklep=([...document.querySelectorAll('.view,nav,#menu')].map(e=>e.textContent).join(' ').match(/.{25}(Google Play|Sklep\w* Play|Android).{25}/g)||[]);
 const c=getComputedStyle(document.documentElement);R.sat=c.getPropertyValue('--sat').slice(0,40);const d=document.createElement('div');d.style.cssText='position:fixed;height:var(--sat);width:var(--sab)';document.body.append(d);R.gora=d.offsetHeight;R.dol=d.offsetWidth;d.remove();
 {const b=document.getElementById('iosBar');if(b){b.style.pointerEvents='auto';R.pasek=b.offsetHeight+(document.elementFromPoint(40,20)===b?' na wierzchu':' pod spodem');b.style.pointerEvents='none'}}
 R.szer=[document.documentElement.scrollWidth,innerWidth];R.canvas=[...document.querySelectorAll('canvas')].filter(vis).length;
 if(window.TFT==='lock'){R.tekst=document.getElementById('slLock').innerText.slice(0,1500);for(const[p,m,o]of[['NativePurchases','getProducts',{productIdentifiers:['pl.taryfikator.mandaty.pro.roczny','pl.taryfikator.mandaty.pro.miesieczny'],productType:'subs'}],['NativePurchases','getPurchases',{productType:'subs'}],['NativePurchases','isBillingSupported',{}],['AppUpdate','getAppUpdateInfo',{country:'pl'}]])try{R[m]=JSON.stringify(await nat(p,m,o)).slice(0,300)}catch(e){R[m]='BŁĄD '+(e.message||e)}}
 R.bledy=E;
 try{await nat('Filesystem','writeFile',{path:'wynik.json',data:JSON.stringify(R),directory:'DOCUMENTS',encoding:'utf8'})}catch(e){console.log('zapis',e)}
});
})();
