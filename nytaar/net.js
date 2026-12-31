'use strict';
/* Nytårs-Jeopardy: tavle (fx iPad) + én telefon pr. hold.
   Tavlen ejer spillet. Telefonerne sender kun ønsker (vælg felt, dømt rigtigt …),
   og tavlen sender hver telefon præcis det, holdet må se – svaret kun til værten.
   Forbindelsen går direkte mellem enhederne (WebRTC via PeerJS); brug gerne samme wifi.
   Test: ?bc bruger BroadcastChannel i samme browser, ?ps=vært:port en lokal PeerJS-server. */
const NBC=URLQ.has('bc'),NPS=URLQ.get('ps'),PFX='nyt26'+(PROVE?'p':'')+'-';
function peerOpts(){if(!NPS)return{debug:0};const[h,p]=NPS.split(':');return{host:h,port:+p||9000,path:'/',secure:false,debug:0}}
// enhederne taler aldrig direkte sammen: alt går via beskedserverne. Direkte forbindelse (PeerJS) kun til test med ?p2p eller ?ps
const P2P=URLQ.has('p2p')||!!URLQ.get('ps');
const joinUrl=()=>location.href.split(/[?#]/)[0]+'?hold='+S.code+(PROVE?'&prove':'')+(GALLA?'':'&klassisk')+(NBC?'&bc':'')+(NPS?'&ps='+NPS:'')+(URLQ.has('p2p')?'&p2p':'')+(URLQ.get('mq')?'&mq='+encodeURIComponent(URLQ.get('mq')):'');
const PHASES=['board','dd','q','steal','rev'];

/* ================= tavlen ================= */
let HOST=null,NSTAT='Starter…';const CONNS=new Set();
function mkCode(){const A='ABCDEFGHJKLMNPRSTUVXYZ';let c='';for(let i=0;i<4;i++)c+=A[Math.floor(Math.random()*A.length)];return c}
function netStatus(t){NSTAT=t;const e=$('nstat');if(e)e.textContent=t}
function netHas(i){for(const c of CONNS)if(c.team===i)return true;return false}
function mkConn(send){const c={team:null,seen:Date.now(),send:o=>{try{send(o)}catch(e){}}};c.close=()=>{if(CONNS.delete(c)&&S)render()};return c}
function netHost(){if(HOST)return;if(!S.code){S.code=mkCode();save()}
  if(NBC){const ch=new BroadcastChannel(PFX+S.code);HOST=ch;ch.onmessage=busHost(m=>ch.postMessage(m));netStatus('Klar');return}
  if(P2P)hostStart();relayStart()}
function busHost(post){const vc={};return e=>{const m=e.data;if(!m||m.to||!m.from)return;let c=vc[m.from];
  const mk=()=>{const k=mkConn(d=>post({to:m.from,d,via:k.via}));k.via=m.via;return k};
  if(m.open){if(c)c.close();c=vc[m.from]=mk();hostConn(c);return}
  if(m.close){if(c)c.close();delete vc[m.from];return}
  // ukendt afsender, fx efter tavlen er genindlæst: telefonen kendes igen på sin første besked
  if(!c){c=vc[m.from]=mk();CONNS.add(c)}
  c.via=m.via;hostMsg(c,m.d)}}
// reserveforbindelsen: tavlen lytter altid også via MQTT-brokerne
let RH=null;const relayBase=()=>'nyt26/'+PFX+S.code;
function relayStart(){if(NBC||typeof relayHost!=='function')return;if(RH&&RH.code===S.code)return;if(RH)RH.close();
  netStatus('Forbinder til beskedserverne…');
  RH=relayHost(relayBase(),busHost(m=>RH&&RH.postMessage(m)),n=>netStatus(n?'Klar – telefonerne kan forbinde (via '+n+' af '+RELAYS.length+' beskedservere)':'Ingen forbindelse til beskedserverne – prøver igen…'));RH.code=S.code}
function hostStart(){const start=hostStart;const p=new Peer(PFX+S.code,peerOpts());HOST=p;
    p.on('open',()=>netStatus('Klar – telefonerne kan forbinde'));
    p.on('connection',dc=>{const c=mkConn(d=>{if(dc.open)dc.send(d)});
      dc.on('open',()=>hostConn(c));dc.on('data',d=>hostMsg(c,d));dc.on('close',c.close);dc.on('error',c.close)});
    p.on('disconnected',()=>{netStatus('Forbinder igen…');setTimeout(()=>{if(!p.destroyed)p.reconnect()},1500)});
    p.on('error',e=>{if(e.type==='peer-unavailable')return;netStatus('Ingen forbindelse ('+e.type+') – prøver igen…');
      // koden er optaget (fx af en gammel fane): efter et par forsøg vælges en ny kode og QR-kode
      if(e.type==='unavailable-id'&&++IDFAIL>=3){IDFAIL=0;S.code=mkCode();save();netStatus('Ny kode: '+S.code+' – scan QR-koden igen');setTimeout(()=>{render();if(S.ph!=='setup')netModal()},50)}
      if(['unavailable-id','network','server-error','socket-error','socket-closed'].includes(e.type)){p.destroy();if(HOST===p)HOST=null;setTimeout(()=>{if(!HOST)start()},3000)}})
  p.on('open',()=>{IDFAIL=0})}
let IDFAIL=0;
// vagthund: tavlen holder selv forbindelsen i live (fx efter iPad'en har sovet)
function hostWatch(){if(!S||!S.net||NBC)return;relayStart();if(!P2P){for(const c of[...CONNS])if(Date.now()-c.seen>12000)c.close();return}if(!HOST){hostStart();return}
  if(HOST.destroyed){HOST=null;hostStart()}else if(HOST.disconnected){netStatus('Forbinder igen…');try{HOST.reconnect()}catch(e){HOST.destroy();HOST=null;hostStart()}}
  for(const c of[...CONNS])if(Date.now()-c.seen>12000)c.close()}
setInterval(hostWatch,4000);
// en skjult tavle-fane slipper koden, så den synlige fane kan bruge den
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(CLIENT)cConnect(true);else hostWatch()}
  else if(!CLIENT&&!NBC&&(HOST||RH)){if(HOST&&HOST.destroy)HOST.destroy();HOST=null;if(RH){RH.close();RH=null}for(const c of[...CONNS])c.close()}});
function hostRestart(){if(NBC)return;for(const c of[...CONNS])c.close();if(HOST&&HOST.destroy)HOST.destroy();HOST=null;if(RH){RH.close();RH=null}netStatus('Genstarter…');setTimeout(hostStart,1500)}
function hostConn(c){CONNS.add(c);sendTo(c);render()}
function sendTo(c){c.send({t:'view',v:view(c.team)})}
let syncT=0;function netSync(){if(!S||!S.net)return;for(const c of CONNS)sendTo(c);syncT=Date.now()}
setInterval(()=>{if(S&&S.net&&Date.now()-syncT>2500)netSync()},1000);
function hostMsg(c,m){if(!m||typeof m!=='object')return;c.seen=Date.now();if(!CONNS.has(c))CONNS.add(c);
  // en telefon, tavlen ikke kender holdet for (fx efter genindlæsning), melder sit hold i hvert ping
  if(m.t==='ping'){if(c.team==null&&Number.isInteger(m.team))m={t:'hello',team:m.team};else return}
  if(m.t==='hello'){const t=m.team;c.team=(Number.isInteger(t)&&t>=0&&t<3)?t:null;
    // en ny telefon overtager holdet (fx hvis den gamle har mistet forbindelsen)
    if(c.team!=null)for(const o of CONNS)if(o!==c&&o.team===c.team){o.team=null;o.send({t:'kicked'})}
    sendTo(c);render();return}
  // hvert tryk kvitteres; et tryk sendt igen efter genforbindelse udføres kun én gang
  if(m.t==='cmd'&&c.team!=null){if(m.id==null||LASTID[c.team]!==m.id){LASTID[c.team]=m.id;netCmd(c.team,m.c,m.x)}c.send({t:'ack',id:m.id});sendTo(c)}}
const LASTID={};
function netCmd(t,c,x){const ro=PHASES.includes(S.ph)?roles():{},is=r=>ro[r]===t;
  switch(c){
    case 'pick':if(S.ph==='board'&&is('a')&&/^\d+-\d+$/.test(x)&&!S.used[S.r+':'+x]){const[ci,qi]=x.split('-').map(Number);if(R().cats[ci]&&R().cats[ci].qs[qi])act(()=>pickTile(x))}break;
    case 'ddgo':if(S.ph==='dd'&&is('a'))act(()=>{S.cur.stake=Math.max(100,Math.min(ddMax(),Math.round(+x/100)*100||100));startQ()});break;
    case 'hint':if(S.ph==='q'&&is('a')&&!S.cur.hint&&!S.cur.dd&&!S.cur.closest&&S.teams[t].hints>0&&qOf(S.cur.k).h)act(()=>{S.cur.hint=true;S.teams[t].hints--});break;
    case 'judge':if(is('h')){if(S.ph==='q'&&!S.cur.closest)act(()=>judge(!!x));else if(S.ph==='steal')act(()=>stealJudge(!!x))}break;
    case 'closest':if(is('h')&&S.ph==='q'&&S.cur.closest&&['a','s','b'].includes(x))act(()=>closest(x==='b'?[ro.a,ro.s]:[ro[x]]));break;
    case 'swap':if(is('h')&&S.ph==='q'&&hasRes())act(swapQ);break;
    case 'next':if(S.ph==='rev'&&is('h'))act(next);break;
    case 'undo':if(is('h')&&['q','steal','rev'].includes(S.ph))undo();break;
    case 'fbet':if(S.ph==='fbet'){const v=Math.max(0,Math.min(fMax(t),Math.round(+x/100)*100||0));act(()=>{S.fin.st[t]=v})}break;
    case 'fans':if(S.ph==='fq'){S.fin.ans=S.fin.ans||[null,null,null];S.fin.ans[t]=String(x||'').slice(0,140).trim()||null;save();render()}break}}
// det, et hold må se
function view(t){const v={ph:S.ph,me:t,code:S.code,teams:S.teams.map(x=>({name:x.name,score:x.score,hints:x.hints})),taken:[...CONNS].map(c=>c.team).filter(x=>x!=null)};
  if(S.ph==='setup')return v;
  if(S.r<QUIZ.rounds.length)v.round={n:S.r+1,of:QUIZ.rounds.length,title:R().title};
  if(PHASES.includes(S.ph)){const ro=roles();v.ro=ro;v.role=t==null?'':ro.h===t?'h':ro.a===t?'a':'s'}
  if(S.ph==='board')v.board=R().cats.map((c,ci)=>({name:c.name,qs:c.qs.map((q,qi)=>({k:ci+'-'+qi,v:q.v,used:!!S.used[S.r+':'+ci+'-'+qi]}))}));
  if(S.cur&&['dd','q','steal','rev'].includes(S.ph)){const c=S.cur,q=qOf(c.k);
    v.cur={cat:R().cats[+c.k.split('-')[0]].name,v:c.v,dd:c.dd,stake:c.stake,closest:c.closest,worth:c.hint?half(c.v):c.v,left:(c.until||0)-Date.now()};
    if(S.ph==='dd')v.cur.ddMax=ddMax();
    else{v.cur.q=q.q;v.cur.hint=c.hint?q.h:null;v.cur.canHint=!c.hint&&!c.dd&&!c.closest&&!!q.h&&S.teams[ro().a].hints>0;v.cur.canSwap=hasRes();
      if(v.role==='h'||S.ph==='rev'){v.cur.a=q.a;v.cur.acc=q.acc}
      if(S.ph==='rev'){v.cur.res=c.res;v.cur.f=q.f;v.next=(v.ro.h+1)%3}}}
  if(S.fin&&['fbet','fq','frev'].includes(S.ph)){const F=S.fin;
    v.fin={cat:QUIZ.final.cat||'Årets øjeblik',ready:F.st.map(x=>x!=null),mine:t!=null?F.st[t]:null,mx:t!=null?fMax(t):0,myAns:t!=null&&F.ans?F.ans[t]:null};
    if(S.ph!=='fbet'){v.fin.q=QUIZ.final.q;v.fin.left=(F.until||0)-Date.now()}
    if(S.ph==='frev'){v.fin.a=QUIZ.final.a;v.fin.ok=F.ok}}
  if(S.ph==='end')v.win=S.win;
  return v}
const ro=()=>roles();
function netPanel(){const url=joinUrl();let svg='';try{const q=qrcode(0,'M');q.addData(url);q.make();svg=q.createSvgTag(6,2)}catch(e){}
  return `<div class="tm center"><div><b>Scan med hvert holds telefon</b></div><div class="qr">${svg}</div>
  <div class="mut">eller åbn linket og indtast koden</div><div class="code">${esc(S.code||'')}</div>
  <div class="src" style="text-align:center">${esc(url)}</div>
  <div class="list">${S.teams.map((t,i)=>`<div>${netHas(i)?'<span class="on">✓ 📱</span>':'<span class="off">⏳</span>'} ${tn(i)}</div>`).join('')}</div>
  <div class="mut" id="nstat">${esc(NSTAT)}</div></div>`}
function netModal(){modal(`<h2>📱 Telefoner</h2>${netPanel()}
  <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="man" ${S.manual?'checked':''} style="width:24px;height:24px"> Vis svar og dømme-knapper på tavlen også (nødløsning)</label>
  <button id="hrs">↻ Genstart forbindelsen</button><p class="mut">Telefonerne forbinder selv igen bagefter.</p>`);
  $('man').onchange=e=>{S.manual=e.target.checked;save();render()};$('hrs').onclick=()=>{hostRestart();$('modal').classList.add('hide')}}

/* ================= holdets telefon ================= */
let cMode=P2P&&!URLQ.has('relay')?'p2p':'relay',cRel=null,cRelIdx=0,cRelId=Math.random().toString(36).slice(2,10),cSince=0,cNF=false,cHad=false,cKick='',cPend=null,CV=null,CC=null,CT=null,CSIG='',cLast=0,cPeer=null,cBC=null,cMsg='Forbinder til tavlen…',cTmp=null,cDraft='',cPrevRole='',cRebet=false;
const CKEY='nyt26-hold-'+CLIENT;
function clientInit(){document.body.classList.add('client');const t=sessionStorage.getItem(CKEY);CT=t==null||t===''?null:+t;
  document.title='Nytårs-Jeopardy · hold';cConnect();setInterval(()=>{if(CC)CC.send({t:'ping',team:CT});
    // ingen direkte forbindelse efter 9 sek.: skift til reserveforbindelsen
    
    if(Date.now()-cLast>(cHad?9000:(cMode==='relay'?12000:25000))){if(cMode==='relay')cRelIdx++;cConnect(true)}},2000);setInterval(cTick,250);cRender()}
function cConnect(force){cLast=Date.now();
  if(NBC){if(cBC){try{cBC.postMessage({from:cBC.id,close:1});cBC.close()}catch(e){}}
    const ch=new BroadcastChannel(PFX+CLIENT);ch.id=Math.random().toString(36).slice(2);cBC=ch;
    ch.onmessage=e=>{if(e.data&&e.data.to===ch.id)cData(e.data.d)};CC={send:d=>ch.postMessage({from:ch.id,d})};
    ch.postMessage({from:ch.id,open:1});CC.send({t:'hello',team:CT});return}
  cSince=Date.now();cGot=false;
  if(cMode==='relay'){if(cPeer){try{cPeer.destroy()}catch(e){}cPeer=null}cRelay();return}
  // ingen svar fra tavlen: start helt forfra med en ny forbindelse
  if(force&&cPeer){try{cPeer.destroy()}catch(e){}cPeer=null;CC=null}
  if(!cPeer||cPeer.destroyed){cStep('1/3 Forbinder til internet-serveren…');cPeer=new Peer(peerOpts());const p=cPeer;
    p.on('open',()=>{cStep('2/3 Leder efter tavlen med koden '+CLIENT+'…');cDial()});p.on('disconnected',()=>{if(!p.destroyed)p.reconnect()});
    p.on('error',e=>{if(e.type==='peer-unavailable')cNF=true;cLast=Date.now()-(cHad?0:15000);cMsg=e.type==='peer-unavailable'?'Tavlen med koden '+CLIENT+' blev ikke fundet. Er fluebenet "Hvert hold har sin egen telefon" sat på iPad\'en, og er siden åben dér? Prøver igen…'
      :e.type==='browser-incompatible'?'Denne browser kan ikke forbinde. Prøv Safari eller Chrome.':'Ingen forbindelse til serveren ('+e.type+') – prøver igen…';cRender();
      if(['network','server-error','socket-error','socket-closed'].includes(e.type)){p.destroy()}})}
  else if(cPeer.open)cDial()}
let cGot=false;
function cRelay(){if(cRel){try{cRel.postMessage({from:cRel.id,close:1});cRel.close()}catch(e){}}CC=null;
  cStep('Forbinder til beskedserver '+(cRelIdx%RELAYS.length+1)+' af '+RELAYS.length+'…');
  const r=relayClient('nyt26/'+PFX+CLIENT,cRelId,cRelIdx,e=>{const m=e.data;if(m&&m.to===cRelId&&cRel===r)cData(m.d)},
    ()=>{if(cRel!==r)return;r.postMessage({from:cRelId,open:1});CC={send:d=>r.postMessage({from:cRelId,d})};CC.send({t:'hello',team:CT});
      cStep('Forbundet til beskedserveren – venter på tavlen med koden '+CLIENT+'… (er spillet åbent på iPad\'en med fluebenet sat?)');if(cPend&&Date.now()-cPend.at<20000)CC.send({t:'cmd',c:cPend.c,x:cPend.x,id:cPend.id})},
    ()=>{if(cRel===r)CC=null});cRel=r}
function cStep(t){if(!cHad||!CC){cMsg=t;cRender()}}
function cDial(){cNF=false;const dc=cPeer.connect(PFX+CLIENT,{reliable:true,serialization:'json'});
  setTimeout(()=>{if(!dc.open&&!cHad&&!cNF)cStep('3/3 Opretter forbindelse til tavlen… Bliver det ved: tjek at iPad\'en står med fluebenet "Hvert hold har sin egen telefon", og at telefonen er på samme wifi.')},2500);
  dc.on('open',()=>{CC={send:d=>{if(dc.open)dc.send(d)},dc};cMsg=cHad?'':'Forbundet – venter på tavlen…';CC.send({t:'hello',team:CT});
    if(cPend&&Date.now()-cPend.at<20000)CC.send({t:'cmd',c:cPend.c,x:cPend.x,id:cPend.id})});
  dc.on('data',cData);dc.on('close',()=>{if(CC&&CC.dc===dc){CC=null;cMsg='Forbindelsen blev afbrudt – forbinder igen…';cRender()}})}
addEventListener('pagehide',()=>{if(cRel)try{cRel.postMessage({from:cRel.id,close:1})}catch(e){}if(cBC)cBC.postMessage({from:cBC.id,close:1});if(HOST&&HOST.destroy)HOST.destroy()});
function cData(m){cLast=Date.now();if(!m)return;
  if(m.t==='kicked'){CT=null;sessionStorage.setItem(CKEY,'');cKick='En anden telefon har overtaget holdet. Vælg hold igen, hvis det var en fejl.';CSIG='';cRender();return}if(m.t==='ack'){if(cPend&&cPend.id===m.id){cPend=null;CSIG=''}return}
  if(m.t!=='view')return;cHad=true;cGot=true;CV=m.v;CV.got=Date.now();if(cMsg){cMsg='';CSIG=''}
  const sig=JSON.stringify(CV,(k,x)=>k==='left'||k==='got'?undefined:x);if(sig!==CSIG){CSIG=sig;cRender()}}
// hvert tryk sendes til tavlen; kommer der ikke svar, forbinder telefonen igen og sender trykket igen
function cSend(c,x){cPend={c,x,at:Date.now(),id:Date.now().toString(36)+Math.random().toString(36).slice(2,6)};
  if(CC)CC.send({t:'cmd',c,x,id:cPend.id});else{cMsg='Ingen forbindelse – forbinder igen…';cConnect(true)}
  CSIG='';cRender()}
function cPickTeam(i){CT=i;cKick='';sessionStorage.setItem(CKEY,i==null?'':i);if(CC)CC.send({t:'hello',team:CT});CSIG='';cRender()}
function cTick(){if(cPend&&Date.now()-cPend.at>3500&&!cPend.retried){cPend.retried=1;cMsg='Tavlen svarede ikke – forbinder igen…';cRender();cConnect(true)}
  if(cPend&&Date.now()-cPend.at>20000){cPend=null;cMsg='Trykket nåede ikke frem – prøv igen';CSIG='';cRender()}
  const tm=$('tm');if(!tm||!CV)return;const left=CV.ph==='fq'?CV.fin.left:CV.cur&&CV.cur.left;
  const s=Math.ceil(((left||0)-(Date.now()-CV.got))/1000);tm.textContent=s>0?s:'Tiden er gået!';tm.classList.toggle('low',s>0&&s<=5);tm.classList.toggle('out',s<=0)}
function cTop(){const v=CV;$('top').innerHTML=v.teams.map((m,i)=>{const r=v.ro?(v.ro.h===i?'h':v.ro.a===i?'a':'s'):'';
    return `<div class="sc ${r} ${i===CT?'me':''}"><div class="n">${i===CT?'⭐ ':''}${esc(m.name)}</div><div class="p">${fmt(m.score)}</div><div class="role">${r?ROLE[r]:''}</div></div>`}).join('');
  $('info').innerHTML=`<span>${v.round?`Runde ${v.round.n}/${v.round.of}: <b>${esc(v.round.title)}</b>`:'<b>Nytårs-Jeopardy</b>'}</span><button class="netb" id="crc">${CC&&!cMsg?'🟢':'🔴'} Forbind igen</button><button class="netb" id="cswap">Skift hold</button>`;$('cswap').onclick=()=>cPickTeam(null);$('crc').onclick=cReconnect}
function cReconnect(){cMsg='Forbinder igen…';CSIG='';cRender();cConnect(true)}
const T=i=>esc(CV.teams[i].name);
function cStake(min,mx,init,label,cb){cTmp=cTmp==null?init:cTmp;return{html:`<div class="stake" id="stv">${fmt(cTmp)}</div><input type="range" id="st" min="${min}" max="${mx}" step="100" value="${cTmp}">
  <div class="row"><button data-d="-500">−500</button><button data-d="-100">−100</button><button data-d="100">+100</button><button data-d="500">+500</button></div><p class="mut center">Højst ${fmt(mx)} point</p><button class="gold big" id="sgo">${label}</button>`,
  bind(){const set=x=>{cTmp=Math.max(min,Math.min(mx,x));$('stv').textContent=fmt(cTmp);$('st').value=cTmp};$('st').oninput=e=>set(+e.target.value);
    $('app').querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>set(cTmp+ +b.dataset.d));$('sgo').onclick=()=>{cb(cTmp);cTmp=null}}}}
function cRender(){const y=scrollY;requestAnimationFrame(()=>scrollTo(0,y));const a=$('app'),foc=document.activeElement&&document.activeElement.id==='fans';
  if(!CV){$('top').innerHTML='';$('info').innerHTML='';a.innerHTML=`<h1>🎆 Nytårs-Jeopardy</h1><div class="code">${esc(CLIENT)}</div><p class="center">${esc(cMsg)}</p><button class="gold big" id="crc2">↻ Forbind igen</button>`;$('crc2').onclick=cReconnect;return}
  if(CT==null||CT>2){$('top').innerHTML='';$('info').innerHTML='';a.innerHTML=`${cKick?`<div class="banner o">${esc(cKick)}</div>`:''}<h1>Hvilket hold er I?</h1><div class="list">${CV.teams.map((t,i)=>`<button class="big ${CV.taken.includes(i)?'':'gold'}" data-t="${i}">${esc(t.name)}${CV.taken.includes(i)?'<br><small>har en telefon – tryk for at overtage</small>':''}</button>`).join('')}</div><p class="center mut">Har jeres telefon mistet forbindelsen? Vælg bare jeres hold her – så overtager denne telefon.</p>`;
    a.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>cPickTeam(+b.dataset.t));return}
  cTop();const v=CV,c=v.cur,me=T(CT);let h='';
  if(v.role&&v.role!==cPrevRole){if(v.role==='h'||(v.role==='a'&&v.ph==='board'))try{navigator.vibrate&&navigator.vibrate(150)}catch(e){}}cPrevRole=v.role||'';
  const qc=()=>`<div class="qcard"><div class="qmeta"><span>${esc(c.cat)}</span><span>${c.dd?'Dobbelt op · '+fmt(c.stake):fmt(c.v)}</span></div><div class="qtext">${esc(c.q)}</div></div>`;
  const ans=()=>`<div class="ans"><div class="mut">Svar – kun jer (oplæserne) kan se det</div><div class="a">${esc(c.a)}</div>${c.acc?`<div>Godkend også: ${esc(c.acc)}</div>`:''}</div>`;
  const judgeB=!v.ro?'':v.ph==='steal'?`<div class="row"><button class="ok big" data-j="1">✓ Rigtigt<br><small>${T(v.ro.s)} får pointene</small></button><button class="bad big" data-j="0">✗ Forkert<br><small>ingen får point</small></button></div>`
    :`<div class="row"><button class="ok big" data-j="1">✓ Rigtigt<br><small>${T(v.ro.a)} får pointene</small></button><button class="bad big" data-j="0">✗ Forkert / kan ikke svare<br><small>${c&&c.dd?'de mister indsatsen':'→ '+T(v.ro.s)+' får chancen'}</small></button></div>`;
  let bind=null;
  switch(v.ph){
    case 'setup':h=`<h1>Velkommen, ${me}!</h1><p class="center">Telefonen er forbundet. Spillet starter på tavlen.</p><p class="center mut">Hold telefonen klar – den viser, hvad I skal, når det er jeres tur.</p>`;break;
    case 'board':if(v.role==='a'){h=`<div class="who"><b>I vælger et felt!</b></div><div class="grid" style="grid-template-columns:repeat(${v.board.length},1fr);grid-template-rows:auto repeat(${Math.max(...v.board.map(x=>x.qs.length))},1fr)">`+
        v.board.map(x=>`<div class="ch">${esc(x.name)}</div>`).join('');const nq=Math.max(...v.board.map(x=>x.qs.length));
        for(let i=0;i<nq;i++)for(const x of v.board){const q=x.qs[i];h+=q?`<button class="tile${q.used?' used':''}" data-k="${q.k}" ${q.used?'disabled':''}>${q.used?'':fmt(q.v)}</button>`:'<div></div>'}h+='</div>'}
      else h=`<div class="who"><b>${T(v.ro.a)}</b> vælger et felt</div>${v.role==='h'?'<div class="banner">🎤 I læser op! I får spørgsmålet og svaret her – læs spørgsmålet højt.</div>':'<div class="banner o">🦊 Lyt godt efter – svarer de forkert, kan I stjæle!</div>'}`;break;
    case 'dd':if(v.role==='a'){const st=cStake(100,c.ddMax,c.stake,'Vis spørgsmålet',x=>cSend('ddgo',x));h=`<div class="dd">DOBBELT OP!</div><p class="center">Hvor meget tør I satse? Rigtigt giver indsatsen, forkert koster den.</p>`+st.html;bind=st.bind}
      else h=`<div class="dd">DOBBELT OP!</div><div class="who"><b>${T(v.ro.a)}</b> sætter deres indsats…</div>`;break;
    case 'q':h=qc()+`<div class="timer" id="tm"></div>`;
      if(v.role==='h'){h+=`<div class="banner">🎤 Læs spørgsmålet højt</div>`+(c.hint?`<div class="hintbox">💡 Hint (læs højt): ${esc(c.hint)}</div>`:'')+ans()+
        (c.closest?`<div class="row"><button class="ok" data-c="a">${T(v.ro.a)} var tættest</button><button class="ok" data-c="s">${T(v.ro.s)} var tættest</button></div><button data-c="b">Lige tæt – begge får point</button>`:judgeB)+
        `<div class="foot"><button class="small" id="cswapq" ${c.canSwap?'':'disabled'}>Byt spørgsmål</button><button class="small" id="cundo">↶ Fortryd</button></div>`}
      else if(v.role==='a')h+=c.closest?`<div class="banner">Sig jeres tal højt!</div>`:`<div class="banner">🙋 Svar højt!</div>`+(c.hint?`<div class="hintbox">💡 Hint: ${esc(c.hint)}</div>`:'')+(c.dd?'':`<button id="chint" ${c.canHint?'':'disabled'}>💡 Brug joker: hint (${v.teams[CT].hints} tilbage, halve point)</button>`);
      else h+=c.closest?`<div class="banner o">Sig jeres tal højt – tættest på vinder!</div>`:`<div class="banner o">🦊 Vær klar – svarer ${T(v.ro.a)} forkert, får I chancen!</div>`;break;
    case 'steal':h=(v.role==='h'?`<div class="banner" style="background:var(--bad);color:#fff">✗ ${T(v.ro.a)} svarede forkert – det er registreret</div><div class="banner o" style="font-size:22px">🦊 Nu svarer <b>${T(v.ro.s)}</b> – døm DERES svar</div>`:'')+qc()+`<div class="timer" id="tm"></div>`;
      if(v.role==='h')h+=ans()+judgeB+`<div class="foot"><span></span><button class="small" id="cundo">↶ Fortryd</button></div>`;
      else if(v.role==='s')h+=`<div class="banner o">🦊 STJÆL NU! Svar højt for ${fmt(c.worth)} point</div>`;else h+=`<div class="banner">Øv! ${T(v.ro.s)} får chancen…</div>`;break;
    case 'rev':{const r=c.res,txt=r.t.length?r.t.map(i=>`${T(i)} ${r.d>=0?'+':''}${fmt(r.d)}`).join(' · '):'Ingen fik point';
      h=qc()+`<div class="ans"><div class="mut">Det rigtige svar</div><div class="a">${esc(c.a)}</div></div><div class="res" style="color:${r.d<0?'var(--bad)':r.t.length?'var(--ok)':'var(--mut)'}">${txt}</div>${c.f?`<div class="fact">🗞️ ${esc(c.f)}</div>`:''}`;
      if(v.role==='h')h+=`<button class="gold big" id="cnext">Næste spørgsmål</button><div class="foot"><span></span><button class="small" id="cundo">↶ Fortryd</button></div>`;
      else if(v.next===CT)h+=`<div class="banner">🎤 I læser op på næste spørgsmål</div>`;break}
    case 'rend':h=`<h1>Runden er slut!</h1><p class="center">Se stillingen på tavlen. Næste runde startes på tavlen.</p>`;break;
    case 'fbet':{const F=v.fin;if(F.mine==null||cRebet){const st=cStake(0,F.mx,F.mine||0,'Gem vores indsats',x=>{cRebet=false;cSend('fbet',x)});h=`<h1>🎆 Finalen</h1><div class="qcard"><div class="qmeta"><span>Kategori</span></div><div class="qtext">${esc(F.cat)}</div></div><p class="center">Hvor meget satser I? Hold skærmen skjult for de andre!</p>`+st.html;bind=st.bind}
      else h=`<h1>🎆 Finalen</h1><div class="banner">✓ Jeres indsats er gemt: ${fmt(F.mine)}</div><p class="center mut">Venter på de andre hold…</p><button id="cre">Ret indsats</button>`;break}
    case 'fq':{const F=v.fin;h=`<div class="qcard"><div class="qmeta"><span>Nytårsfinalen</span><span>Indsats ${fmt(F.mine||0)}</span></div><div class="qtext">${esc(F.q)}</div></div><div class="timer" id="tm"></div>
      <textarea id="fans" maxlength="140" placeholder="Skriv jeres svar her">${esc(cDraft||F.myAns||'')}</textarea><button class="gold big" id="cfa">${F.myAns?'✓ Sendt – send igen':'Send svar'}</button>${F.myAns?`<p class="center mut">Jeres svar: »${esc(F.myAns)}«</p>`:''}`;break}
    case 'frev':{const F=v.fin,ok=F.ok[CT];h=`<div class="qcard"><div class="qtext">${esc(F.q)}</div></div><div class="ans"><div class="mut">Det rigtige svar</div><div class="a">${esc(F.a)}</div></div>
      <p class="center">Jeres svar: »${esc(F.myAns||'–')}« · indsats ${fmt(F.mine||0)}</p>${ok==null?'<p class="center mut">Tavlen dømmer…</p>':`<div class="res" style="color:${ok?'var(--ok)':'var(--bad)'}">${ok?'Rigtigt! +':'Forkert −'}${fmt(F.mine||0)}</div>`}`;break}
    case 'tie':h=`<h1>Uafgjort!</h1><p class="center">Omspillet foregår på tavlen.</p>`;break;
    case 'end':h=`<div class="end">${v.win===CT?'🏆 I vandt! 🏆':'🏆 '+T(v.win)+' vinder!'}</div><p class="center">Godt nytår! 🎆</p>`;if(v.win===CT)burst(80);break}
  a.innerHTML=(cMsg?`<div class="banner o">${esc(cMsg)} <button class="small" id="crc3">↻ Forbind igen</button></div>`:'')+(cPend?'<div class="banner wait">Sender…</div>':'')+h;
  if(GALLA)try{galaCategoryArt(a)}catch(e){}
  if($('crc3'))$('crc3').onclick=cReconnect;if(cPend)a.querySelectorAll('button:not(#crc3)').forEach(b=>b.disabled=true);
  a.querySelectorAll('.tile:not(.used)').forEach(b=>b.onclick=()=>cSend('pick',b.dataset.k));
  a.querySelectorAll('[data-j]').forEach(b=>b.onclick=()=>cSend('judge',b.dataset.j==='1'));
  a.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>cSend('closest',b.dataset.c));
  const on=(id,f)=>{const e=$(id);if(e)e.onclick=f};
  on('chint',()=>cSend('hint'));on('cnext',()=>cSend('next'));on('cundo',()=>cSend('undo'));
  on('cswapq',()=>{if(confirm('Byt til et reservespørgsmål i samme kategori?'))cSend('swap')});
  on('cre',()=>{cRebet=true;cTmp=null;cRender()});
  const fa=$('fans');if(fa){if(foc){fa.focus();fa.setSelectionRange(fa.value.length,fa.value.length)}fa.oninput=()=>cDraft=fa.value;on('cfa',()=>{cSend('fans',fa.value);cDraft=''})}
  if(bind)bind();cTick()}
