"use strict";
const $=q=>document.querySelector(q);
const tabs={story:"Сюжет",ending:"Развязки",archive:"Архив",people:"Герои",foe:"Противники",letters:"Письма"};
const normalize=s=>s.toLocaleLowerCase("ru").replace(/ё/g,"е");
const node=(tag,text="",cls="")=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;return el};
const num=i=>String(i).padStart(2,"0");
const action=(text,handler,cls="")=>{const button=node("button",text,cls);button.type="button";button.addEventListener("click",handler);return button};
const mobile=matchMedia("(max-width:850px)");
let pages=[],index=[],section="story",current=0,timer,generation=0,size=0;
function menu(open){
 $(".spread").classList.toggle("open",open);
 $("#shelf").setAttribute("aria-expanded",String(open));
}
function lock(){
 generation++;clearTimeout(timer);pages=[];index=[];current=0;section="story";
 $("#reader").hidden=true;$("#closed").hidden=false;
 for(const id of ["#groups","#matches","#list","#sheet","#folio","#error"]) $(id).replaceChildren();
 $("#find").value="";$("#pass").type="password";$("#pass").value="";$("#show").textContent="Показать";$("#go").disabled=false;
 menu(false);scrollTo(0,0);
}
function active(){if(pages.length){clearTimeout(timer);timer=setTimeout(lock,15*60*1000)}}
for(const ev of ["pointerdown","keydown","scroll","touchstart"]) document.addEventListener(ev,active,{capture:true,passive:true});
addEventListener("pagehide",lock);
$("#lock").onclick=lock;
$("#show").onclick=()=>{
 const pass=$("#pass"),hidden=pass.type==="password";
 pass.type=hidden?"text":"password"; $("#show").textContent=hidden?"Скрыть":"Показать";
};
$("#unlock").onsubmit=async ev=>{
 ev.preventDefault();const token=++generation;
 const password=$("#pass").value.trim();
 $("#go").disabled=true;
 $("#error").textContent="Открываем книгу…";
 let message="Не удалось загрузить книгу. Проверьте соединение и повторите попытку.";
 try{
  const response=await fetch("./book.bin",{credentials:"omit",cache:"no-store"});
  if(!response.ok)throw Error();
  const data=new Uint8Array(await response.arrayBuffer());
  if(data.length<45)throw Error();
  const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
  const derived=await crypto.subtle.deriveKey({name:"PBKDF2",salt:data.slice(0,16),iterations:600000,hash:"SHA-256"},key,{name:"AES-GCM",length:256},false,["decrypt"]);
  message="Пароль не подошёл. Введите пароль к книге.";
  const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(16,28),additionalData:enc.encode("o17-lore-v1")},derived,data.subarray(28));
  if(token!==generation)return;
  message="Не удалось прочитать книгу.";
  const book=JSON.parse(new TextDecoder().decode(clear));
  const counts={};
  index=book.map(p=>{
   p.no=p.number||((counts[p.section]||0)+1);counts[p.section]=p.no;
   return normalize([p.title,p.place,p.correspondent,p.quote,...p.paragraphs,p.private,p.public,p.number?String(p.number).padStart(3,"0"):""].join(" "));
  });
  pages=book;
  $("#closed").hidden=true;$("#reader").hidden=false;
  $("#pass").value="";$("#pass").type="password";$("#error").textContent="";
  for(const [id,title] of Object.entries(tabs)){
   const tab=action(title,()=>{section=id;$("#find").value="";list();$("#list").scrollTop=0;});
   tab.dataset.section=id;$("#groups").append(tab);
  }
  show(0);active();
 }catch{
  if(token===generation){lock();$("#error").textContent=message;$("#pass").focus()}
 }finally{if(token===generation)$("#go").disabled=false}
};
function list(){
 const q=normalize($("#find").value.trim());
 for(const tab of $("#groups").children){
  const on=!q&&tab.dataset.section===section;
  tab.classList.toggle("active",on);tab.setAttribute("aria-pressed",String(on));
 }
 const results=$("#list");results.replaceChildren();let total=0;
 pages.forEach((p,i)=>{
  if(q?!index[i].includes(q):p.section!==section)return;
  const item=action("",()=>show(i,true));
  item.append(node("small",q?tabs[p.section].slice(0,1)+num(p.no):num(p.no)),node("span",p.title));
  if(q)item.title=tabs[p.section]+" · "+p.place;
  if(i===current)item.setAttribute("aria-current","page");
  results.append(item);total++;
 });
 $("#matches").textContent=q?"Найдено · "+total:tabs[section]+" · "+total;
 if(!total) results.append(node("p","Попробуйте фамилию, место или слово из письма."));
}
function jump(i,label){return action(label,()=>show(i),"jump")}
function show(i,retain=false){
 if(!pages[i])return;
 const p=pages[i];current=i;section=p.section;
 if(!retain)$("#find").value="";
 menu(false);
 const sheet=$("#sheet");sheet.replaceChildren();sheet.className=p.section;
 const label={story:"Глава",archive:"Документ",people:"Герои",foe:"Противники",ending:"Развязка",letters:"Письмо"}[p.section];
 sheet.append(node("div",label+"  "+num(p.no),"overline"),node("h1",p.title),node("div",p.place,"place"));
 if(p.photo){
  const figure=node("figure"),img=node("img");img.alt=p.caption+" · "+p.title;img.src=p.photo;
  figure.append(img);sheet.append(figure);
 }
 if(p.author!==undefined)sheet.append(jump(pages.findIndex(c=>c.person===p.author),p.correspondent+"  ↗"));
 for(const para of p.paragraphs)sheet.append(node("p",para));
 if(p.quote)sheet.append(node("blockquote","«"+p.quote+"»"));
 if(p.private)sheet.append(node("h2","Если вручить лично"),node("p",p.private),node("h2","Если передать в общую сеть"),node("p",p.public));
 if(p.person!==undefined){
  const letters=pages.filter(l=>l.author===p.person);
  if(letters.length)sheet.append(node("h2","Письма"));
  for(const l of letters)sheet.append(jump(pages.indexOf(l),num(l.no)+"　"+l.title+"  ↗"));
 }
 $("#folio").textContent=num(i+1)+"  /  "+pages.length;
 $("#prev").disabled=!i;$("#next").disabled=i===pages.length-1;
 list();scrollTo(0,0);
 const sel=$("#list [aria-current]");
 if(sel)$("#list").scrollTop=sel.offsetTop-$("#list").offsetTop-$("#list").clientHeight/2;
 sheet.focus({preventScroll:true});
}
$("#shelf").onclick=()=>{menu(!$(".spread").classList.contains("open"));scrollTo(0,0)};
$("#find").oninput=()=>{list();$("#list").scrollTop=0};
$("#prev").onclick=()=>show(current-1);
$("#next").onclick=()=>show(current+1);
function zoom(delta){
 size=Math.max(-1,Math.min(1,size+delta));
 $("#reader").className=["small","","big"][size+1];
 $("#smaller").disabled=size===-1;$("#larger").disabled=size===1;
}
$("#smaller").onclick=()=>zoom(-1);
$("#larger").onclick=()=>zoom(1);
mobile.addEventListener("change",()=>menu(false));
document.addEventListener("keydown",ev=>{
 if(!pages.length||ev.ctrlKey||ev.altKey||ev.metaKey)return;
 if(ev.key==="Escape"){if($(".spread").classList.contains("open"))menu(false);else lock();return}
 if(ev.target.tagName==="INPUT")return;
 if(ev.key==="ArrowLeft")show(current-1);
 if(ev.key==="ArrowRight")show(current+1);
});