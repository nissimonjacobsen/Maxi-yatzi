/* Attach only AFTER the authoritative reveal render. This helper never reads answers. */
(function(){
 "use strict";
 const HAS=new Set("r0-c0-q0 r0-c0-q1 r0-c0-q2 r0-c0-q3 r0-c1-q1 r0-c1-q3 r0-c2-q0 r0-c2-q2 r0-c2-q3 r0-c3-q0 r0-c3-q1 r0-c3-q2 r0-c3-q3 r0-c3-res0 r1-c0-q1 r1-c0-q2 r1-c0-q3 r1-c1-q0 r1-c1-q1 r1-c1-q2 r1-c1-q3 r1-c2-q1 r1-c2-q2 r1-c2-q3 r1-c2-res0 r1-c3-q0 r1-c3-q1 r1-c3-q2 r1-c3-q3 r1-c3-res0 r2-c0-q0 r2-c0-q1 r2-c0-q2 r2-c0-q3 r2-c1-q0 r2-c1-q1 r2-c1-q2 r2-c1-q3 r2-c2-q0 r2-c2-q1 r2-c2-q2 r2-c2-q3 r2-c2-res0 r2-c3-q0 r2-c3-q1 r2-c3-q2 r2-c3-q3 r3-c0-q0 r3-c0-q1 r3-c0-q2 r3-c0-q3 r3-c1-q0 r3-c1-q1 r3-c1-q2 r3-c1-q3 r3-c2-q0 r3-c2-q1 r3-c2-q2 r3-c3-q0 r3-c3-q1 r3-c3-q2 r3-c3-q3 r3-c3-res0 r4-c1-q1 r4-c1-q3 r4-c2-q1 r4-c2-q3 r4-c3-q0 r4-c3-q1 r4-c3-q2 r4-c3-q3 tie0 tie1".split(" "));
 window.GALA_HAS=HAS;
 const allowed=/^(r\d+-c\d+-(q\d+|res\d+)|final|tie\d+)$/;
 window.galaRevealArt=function(root,opt){
   if(!root||!opt||!['rev','frev'].includes(opt.phase))return;
   // på tavlen kommer billedet efter Næste-knappen, så knappen altid er synlig
   const anchor=root.querySelector('#go')||root.querySelector('.ans:not(.ctl)')||root.querySelector('.ans');
   if(!anchor||anchor.dataset.artAttached)return;
   const key=String(opt.key||'');if(!allowed.test(key))return;
   let file;
   if(opt.mode==="2025"){
     // Only three non-spoiler sample assets; absent assets intentionally skipped.
     if(!['r0-c0-q0','r0-c1-q0','r0-c2-q0'].includes(key))return;
     file='assets/answers-prove/'+key+'.jpg';
   }else if(opt.mode==="2026"){
     // kun de billeder, der er gennemset; resten viser facit som tekst (fx fotos af virkelige personer er udeladt)
     if(HAS.has(key))file='assets/answers/'+key+'.jpg';
     // egne billeder, som kun ligger på denne enhed (Menu → Egne svarbilleder)
     else{const u=window.LOCALART&&window.LOCALART.get(key);if(!u)return;file=u}
   }else return;
   anchor.dataset.artAttached='1';
   const image=new Image();image.alt=opt.alt||'Illustration af det viste facit';
   image.decoding='async';
   image.onload=()=>{
     // Render may already have advanced: never attach image to a different question.
     if(!anchor.isConnected||!root.contains(anchor))return;
     const figure=document.createElement('figure');figure.className='gala-reveal-art';
     figure.append(image);anchor.after(figure);
   };
   image.onerror=()=>{}; // silently leave original text-only answer
   image.src=file;
 };
})();

