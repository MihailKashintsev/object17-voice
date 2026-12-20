'use strict';
const $=q=>document.querySelector(q),encoder=new TextEncoder(),input=$('#pass'),err=$('#err'),go=$('#go'),inside=$('#inside');
let timer,key,serial=0;
function reset(){
 ++serial;clearTimeout(timer);key=null;inside.replaceChildren();inside.hidden=true;
 $('#lock').hidden=false;input.value='';input.type='password';$('#peek').textContent='Показать';err.textContent='';go.disabled=false;window.scrollTo(0,0)
}
function keep(){if(key){clearTimeout(timer);timer=setTimeout(reset,15*60*1000)}}
for(let event of ['pointerdown','keydown','scroll'])document.addEventListener(event,keep,{passive:true});
window.addEventListener('pagehide',reset);
async function read(path){const res=await fetch(path,{cache:'no-store',credentials:'omit'});if(!res.ok)throw Error('fetch');return new Uint8Array(await res.arrayBuffer())}
async function open(data,token,id){
 return crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:encoder.encode('o17-cast-v1/'+id)},token,data.subarray(12))
}
$('#peek').onclick=()=>{input.type=input.type==='password'?'text':'password';$('#peek').textContent=input.type==='password'?'Показать':'Скрыть'}
$('#login').onsubmit=async e=>{
 e.preventDefault();if(go.disabled)return;
 const now=++serial;go.disabled=true;err.textContent='Открываем ведомость…';
 try{
  const raw=await read('cast.bin');
  const source=await crypto.subtle.importKey('raw',encoder.encode(input.value.trim()),'PBKDF2',false,['deriveKey'])
  const token=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:raw.slice(0,16),iterations:600000},source,{name:'AES-GCM',length:256},false,['decrypt'])
  const data=JSON.parse(new TextDecoder().decode(await open(raw.subarray(16),token,'deck')));
  if(now!==serial)return;
  input.value='';key=token;
  const parsed=new DOMParser().parseFromString(data.deck,'text/html');
  inside.replaceChildren(...parsed.body.children);$('#lock').hidden=true;inside.hidden=false;
  const exit=document.createElement('button');exit.id='exit';exit.textContent='Закрыть';exit.onclick=reset;$('.inner').prepend(exit)
  const notice=document.createElement('div');notice.id='notice';notice.setAttribute('role','status');$('nav').after(notice);
  const items=[...document.querySelectorAll('article')],q=$('nav input'),filters=[...document.querySelectorAll('nav button')];let active=filters[0];
  const norm=s=>s.trim().toLowerCase().replaceAll('ё','е')
  function show(){let n=0;for(let x of items){x.hidden=(active!==filters[0]&&active.textContent!==x.dataset.type)||!norm(x.textContent).includes(norm(q.value));if(!x.hidden)n++}$('#total').textContent='Показано '+n+' из '+items.length}
  q.oninput=show;for(let b of filters)b.onclick=()=>{active.classList.remove('on');active=b;b.classList.add('on');show()};show();
  for(let [i,x] of items.entries()){
   const down=x.querySelector('.open'),name=down.download;down.href='#';
   down.onclick=async ev=>{
    ev.preventDefault();down.textContent='…';
    try{
     const bytes=await open(await read(data.lookup[name]),key,i);if(now!==serial)return;
     const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);down.textContent='PNG ↓'
    }catch{down.textContent='Повторить';notice.textContent='Не удалось загрузить карточку. Откройте ведомость заново.'}
   }
   for(let b of x.querySelectorAll('.code button'))b.onclick=async()=>{
    let code=x.querySelector('code').textContent;
    if(b.dataset.full)code='Объект 17 · '+x.querySelector('h2').textContent+'\n'+$('header a').href+'\nЛичный код\n'+code+'\nПосле записи скачайте ZIP и передайте его Михаилу.';
    const title=b.textContent;
    try{await navigator.clipboard.writeText(code);b.textContent='Скопировано'}catch{b.textContent='Выделите код'}
    setTimeout(()=>b.textContent=title,1600)
   }
  }
  keep();window.scrollTo(0,0)
 }catch(ex){if(now!==serial)return;reset();err.textContent=ex.name==='OperationError'?'Пароль не подошёл. Проверьте раскладку и дефисы.':'Не удалось открыть ведомость. Проверьте подключение и повторите.';input.focus()}
}