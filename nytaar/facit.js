'use strict';
/* Facit til oplæseren: en selvstændig side på oplæserens telefon.
   Den har ingen forbindelse til tavlen – oplæseren trykker på samme felt, som er valgt på tavlen,
   og ser spørgsmål, svar, hint og reservespørgsmål. Markeringer af brugte felter gemmes kun på telefonen. */
function facitInit(){
  const FK='nytaar-facit-'+(PROVE?'prove':'2026');
  let F;try{F=JSON.parse(localStorage.getItem(FK))||{}}catch(e){F={}}
  F.used=F.used||{};F.r=F.r??0;F.len=LENS[F.len]?F.len:'kort';applyLen(F.len);
  const saveF=()=>{try{localStorage.setItem(FK,JSON.stringify(F))}catch(e){}};
  const a=$('app');document.body.classList.add('facit');
  const st=document.createElement('style');st.textContent=`
    body.facit #top,body.facit #info{display:none}
    .ftabs{display:flex;gap:4px;flex-wrap:wrap;justify-content:center}.ftabs button{flex:1;min-width:52px;padding:8px 4px;font-size:15px}
    .ftabs button.on{background:var(--gold);color:#1a1a1a}
    .fg{display:grid;gap:5px}.fg .ch{font-size:12px;line-height:1.15;padding:4px 2px;min-height:44px;display:flex;align-items:center;justify-content:center;text-align:center;word-break:break-word;hyphens:auto}
    .fg .tile{min-height:54px;font-size:20px}.fg .tile.used{background:#0c1847;color:#55607a;text-decoration:line-through}
    .fq{font-size:20px;line-height:1.35}.fa{font-size:26px;font-weight:900;color:var(--gold)}
    .fres{border:1px dashed #8090a8;border-radius:12px;padding:10px;margin-top:6px}`;
  document.head.appendChild(st);
  const tabs=()=>`<div class="ftabs">${QUIZ.rounds.map((r,i)=>`<button data-r="${i}" class="${F.r===i?'on':''}">R${i+1}</button>`).join('')}
    <button data-r="F" class="${F.r==='F'?'on':''}">Finale</button><button data-r="T" class="${F.r==='T'?'on':''}">Omspil</button></div>`;
  const head=`<h1 style="margin:4px 0">🔑 Facit</h1><div class="banner o" style="font-size:15px">Kun for oplæseren – vend ikke skærmen mod de andre.${PROVE?' <b>PRØVESPIL 2025</b>':''}</div>`;
  function board(){
    if(F.r==='F'||F.r==='T')return one();
    const r=QUIZ.rounds[F.r],nc=r.cats.length,nq=Math.max(...r.cats.map(c=>c.qs.length));
    let g=`${head}${tabs()}<div class="mut center">Runde ${F.r+1}: <b>${esc(r.title)}</b> – tryk på det felt, der er valgt på tavlen</div>
      <div class="fg" style="grid-template-columns:repeat(${nc},1fr)">`+r.cats.map(c=>`<div class="ch">${esc(c.name)}</div>`).join('');
    for(let i=0;i<nq;i++)for(let c=0;c<nc;c++){const q=r.cats[c].qs[i],k=F.r+':'+c+'-'+i;
      g+=q?`<button class="tile${F.used[k]?' used':''}" data-k="${c}-${i}">${fmt(q.v)}</button>`:'<div></div>'}
    a.innerHTML=g+`</div><div class="tm"><b>⏱ Spillængde – vælg det samme som på tavlen</b><div class="ftabs">${Object.entries(LENS).map(([k,L])=>`<button data-len="${k}" class="${F.len===k?'on':''}">${L.navn} (${L.n})</button>`).join('')}</div></div>
      <button class="small" id="clr">Fjern alle markeringer</button>
      <a href="${PROVE?'?facit':'?facit&prove'}" class="center mut" style="font-size:13px">${PROVE?'Skift til aftenens facit (2026)':'Skift til prøvespillets facit (2025)'}</a>`;
    bindTabs();
    a.querySelectorAll('[data-len]').forEach(b=>b.onclick=()=>{if(b.dataset.len===F.len)return;F.len=b.dataset.len;F.used={};applyLen(F.len);saveF();board()});
    a.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{F.open=b.dataset.k;F.used[F.r+':'+F.open]=1;saveF();detail()});
    $('clr').onclick=()=>{if(confirm('Fjern alle markeringer af brugte felter på denne telefon?')){F.used={};saveF();board()}}}
  function bindTabs(){a.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{const v=b.dataset.r;F.r=/^\d$/.test(v)?+v:v;F.open=null;saveF();board()})}
  const qBox=(q,t)=>`<div class="qcard"><div class="qmeta"><span>${t}</span>${q.v?`<span>${fmt(q.v)}</span>`:''}</div><div class="fq">${esc(q.q)}</div></div>
    <div class="ans"><div class="mut">Svar</div><div class="fa">${esc(q.a)}</div>${q.acc?`<div>Godkend også: ${esc(q.acc)}</div>`:''}</div>
    ${q.h?`<div class="hintbox">💡 Hint (kun hvis holdet bruger jokeren): ${esc(q.h)}</div>`:''}
    ${q.f?`<div class="fact mut">${esc(q.f)}</div>`:''}`;
  function detail(){const r=QUIZ.rounds[F.r],[c,i]=F.open.split('-').map(Number),cat=r.cats[c],q=cat.qs[i];
    a.innerHTML=`${head}<button id="back">← Tilbage til felterne</button>
      ${cat.closest?'<div class="banner">Tættest på: begge hold siger et tal – den, der er tættest, får pointene</div>':''}
      ${qBox(q,'R'+(F.r+1)+' · '+esc(cat.name))}
      ${cat.res&&cat.res.length?`<details class="fres"><summary><b>Byttede tavlen spørgsmålet? Se reserven</b></summary>${cat.res.map((x,j)=>qBox(x,'Reserve '+(j+1)+' · '+esc(cat.name))).join('')}</details>`:''}
      <button id="back2">← Tilbage til felterne</button><button class="small" id="unuse">Fjern markeringen af dette felt</button>`;
    $('back').onclick=$('back2').onclick=()=>{F.open=null;saveF();board()};
    $('unuse').onclick=()=>{delete F.used[F.r+':'+F.open];F.open=null;saveF();board()};scrollTo(0,0)}
  function one(){const fin=F.r==='F';
    a.innerHTML=`${head}${tabs()}${fin?qBox(QUIZ.final,'Nytårsfinalen · '+esc(QUIZ.final.cat||'Årets øjeblik'))
      :'<div class="mut center">Omspil ved lighed – tavlen viser, hvilket nummer der er i gang</div>'+QUIZ.tie.map((q,j)=>qBox(q,'Omspil '+(j+1))).join('')}`;bindTabs()}
  if(F.open&&typeof F.r==='number')detail();else board()}
