'use strict';
/* Reserveforbindelse: en lille MQTT-klient over WebSocket (MQTT 3.1.1, QoS 0).
   Bruges, når telefon og tavle ikke kan få direkte forbindelse (fx gæstenet eller mobildata).
   Beskederne går via en offentlig MQTT-broker; flere brokere prøves efter tur.
   relayBus(emne, ind, ud, klar) giver et objekt med postMessage/onmessage ligesom BroadcastChannel. */
const RELAYS=(()=>{const q=new URLSearchParams(location.search).get('mq');
  return q?[q]:['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt','wss://test.mosquitto.org:8081/mqtt']})();
function mqttClient(url,onMsg,onUp,onDown){const te=new TextEncoder(),td=new TextDecoder();let ws,buf=new Uint8Array(0),ping=null,up=false,dead=false;const subs=new Set();
  const str=s=>{const b=te.encode(s);return[b.length>>8,b.length&255,...b]};
  const len=n=>{const o=[];do{let d=n%128;n=Math.floor(n/128);if(n>0)d|=128;o.push(d)}while(n>0);return o};
  const pkt=(h,body)=>new Uint8Array([h,...len(body.length),...body]);
  const send=p=>{try{if(ws&&ws.readyState===1)ws.send(p)}catch(e){}};
  function sub(t){subs.add(t);if(up)send(pkt(0x82,[0,1,...str(t),0]))}
  function pub(t,obj){const pl=te.encode(JSON.stringify(obj));const body=new Uint8Array(2+te.encode(t).length+pl.length);const ts=str(t);body.set(ts,0);body.set(pl,ts.length);
    const h=len(body.length);const p=new Uint8Array(1+h.length+body.length);p[0]=0x30;p.set(h,1);p.set(body,1+h.length);send(p)}
  function parse(){for(;;){if(buf.length<2)return;let m=1,n=0,i=1,d;do{if(i>=buf.length)return;d=buf[i++];n+=(d&127)*m;m*=128}while(d&128);
      if(buf.length<i+n)return;const type=buf[0]>>4,qos=(buf[0]>>1)&3,b=buf.subarray(i,i+n);buf=buf.slice(i+n);
      if(type===2){if(b[1]===0){up=true;for(const t of subs)send(pkt(0x82,[0,1,...str(t),0]));onUp&&onUp()}else close()}
      else if(type===3){const tl=(b[0]<<8)|b[1];const t=td.decode(b.subarray(2,2+tl));let o=2+tl;if(qos)o+=2;try{onMsg(t,JSON.parse(td.decode(b.subarray(o))))}catch(e){}}}}
  function close(){if(dead)return;dead=true;up=false;clearInterval(ping);try{ws.close()}catch(e){}onDown&&onDown()}
  try{ws=new WebSocket(url,['mqtt'])}catch(e){setTimeout(close,0);return{sub,pub,close,get up(){return false}}}
  ws.binaryType='arraybuffer';
  ws.onopen=()=>{const id='nyt'+Math.random().toString(36).slice(2,12);send(pkt(0x10,[...str('MQTT'),4,2,0,60,...str(id)]));ping=setInterval(()=>send(new Uint8Array([0xC0,0])),25000)};
  ws.onmessage=e=>{const a=new Uint8Array(e.data),nb=new Uint8Array(buf.length+a.length);nb.set(buf);nb.set(a,buf.length);buf=nb;parse()};
  ws.onclose=close;ws.onerror=close;
  return{sub,pub,close,get up(){return up}}}
/* Tavlen lytter på alle brokere på én gang; en telefon bruger én ad gangen. */
function relayHost(base,onmessage,onState){const cl=[];let stop=false;const st=()=>{if(!stop&&onState)onState(cl.filter(c=>c&&c.up).length)};
  const start=i=>{if(stop)return;const c=mqttClient(RELAYS[i],(t,m)=>{if(m&&m.from){m.via=i;onmessage({data:m})}},st,()=>{st();setTimeout(()=>start(i),5000)});c.sub(base+'/h');cl[i]=c};
  RELAYS.forEach((_,i)=>start(i));
  return{postMessage:m=>{const c=cl[m.via];if(c&&c.up)c.pub(base+'/c/'+m.to,{to:m.to,d:m.d})},close(){stop=true;cl.forEach(c=>c&&c.close())}}}
function relayClient(base,id,i,onmessage,onUp,onDown){const c=mqttClient(RELAYS[i%RELAYS.length],(t,m)=>onmessage({data:m}),onUp,onDown);c.sub(base+'/c/'+id);
  return{id,postMessage:m=>c.pub(base+'/h',m),close:()=>c.close(),get up(){return c.up}}}
