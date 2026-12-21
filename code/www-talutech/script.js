history.scrollRestoration='manual';
try{if(location.hash)history.replaceState(null,'',location.pathname+location.search)}catch(e){}
const top0=()=>scrollTo({top:0,behavior:'instant'});top0();addEventListener('load',top0);
(()=>{const b=document.getElementById('boot'),q=s=>b.querySelector(s),end=()=>{b.classList.add('open');setTimeout(()=>b.remove(),800)};
if(matchMedia('(prefers-reduced-motion:reduce)').matches)return b.remove();
const S=['Protsessor käivitub','Mälu kontroll','Jahutus pöörleb','Ketta skaneerimine','Kõik süsteemid korras ✓'],A='ABCDEF0123456789#%&',t0=performance.now();b.onclick=end;
(function f(t){const p=Math.max(0,Math.min(1,(t-t0)/2600));q('i').style.transform=`scaleX(${p})`;q('#pct').textContent=Math.round(p*100)+'%';
q('#stat').textContent='> '+S[Math.min(4,p*5|0)];
q('#word').textContent=[...'TALUTECH'].map((c,i)=>p*11>i+1?c:A[Math.random()*A.length|0]).join('');
if(p<1)requestAnimationFrame(f);else setTimeout(end,350)})(t0)})();;
const $=s=>document.querySelector(s),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
$('#h1').innerHTML=$('#h1').textContent.split(' ').map((w,i)=>`<span style="animation-delay:${i*.14}s">${w}</span>`).join(' ');

const lines=['> skaneerin...','> jahutus: tolmune','> puhastan...','> kõik korras ✓'];
const bd='Arvutiremont,Veebilehed,Tarkvaraarendus,Hooldus,Kodeerimine,Puhastus,Diagnostika,SSD paigaldus,Viiruste eemaldus,Väljakutsed'.split(',').map(t=>`<i>✦ ${t}</i>`).join('');
$('#band').innerHTML=bd+bd;
const info=[
['Vea põhjuse otsimine, riistvara ja tarkvara kontroll ning soovitus, mida edasi teha.','Remont ja varuosad, kui otsustad töö tellida. Siis arvestatakse diagnostika remondi hinna sisse.','Vea keerukusest ja sellest, kui kaua põhjuse leidmine aega võtab.'],
['Arvuti avamine, tolmu eemaldamine, jahutuse puhastamine, termopasta vahetus ja temperatuuri kontroll.','Kulunud ventilaatori või termopatjade vahetus.','Arvuti tüübist, lahtivõtmise keerukusest ja määrdumise astmest.'],
['SSD või mälu paigaldamine ja kontroll, et arvuti selle ära tunneb.','Varuosa hind. Andmete ülekandmine või süsteemi paigaldus.','Arvuti mudelist ja ligipääsust osadele.'],
['Pahavara otsimine ja eemaldamine, brauseri puhastamine ja kaitse seadistamine.','Süsteemi uuesti paigaldamine, kui puhastamisest ei piisa.','Nakatumise ulatusest ja arvuti kiirusest.'],
['Operatsioonisüsteemi paigaldamine, draiverid ja uuendused. Litsents on kliendi poolt.','Andmete varundamine ja tagasi tõstmine, programmide paigaldus.','Andmete mahust ja lisaseadistuste hulgast.'],
['Tuleme kohale ja vaatame mure üle.','Kohapeal tehtav töö ja varuosad.','Asukohast ja kaugusest.'],
['Lehe kujundus ja ehitus, mis sobib nii telefoni kui arvutisse.','Domeen, majutus, lisalehed, e-pood või muud erilahendused.','Lehtede arvust, funktsioonidest ja sellest, kas tekstid ja pildid on olemas.']];
const dlg=document.createElement('dialog');dlg.id='dlg';document.body.append(dlg);
dlg.onclick=e=>{if(e.target===dlg||e.target.closest('[data-x]'))dlg.close()};
document.querySelectorAll('.price li').forEach((li,i)=>{const open=()=>{const name=li.querySelector('span').firstChild.textContent,[a,b,c]=info[i];
dlg.innerHTML=`<div><h3>${name}</h3><p><strong>${li.querySelector('b').textContent}</strong></p><h4>Mis hinna alla läheb</h4><p>${a}</p><h4>Mis võib lisanduda</h4><p>${b}</p><h4>Millest hind sõltub</h4><p>${c}</p><a class="btn" data-x href="#kontakt">Küsi lähemalt</a> <button class="ghost" data-x>Sulge</button></div>`;dlg.showModal()};
li.tabIndex=0;li.setAttribute('role','button');li.onclick=open;li.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}}});
let l=0,c=0;
(function type(){const s=lines[l];$('#log').textContent=s.slice(0,++c);
if(c>=s.length){l=(l+1)%lines.length;c=0;setTimeout(type,1100)}else setTimeout(type,60)})();


const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.15});
document.querySelectorAll('.rv').forEach((e,i)=>{e.style.transitionDelay=(i%3)*.12+'s';io.observe(e)});
document.querySelectorAll('.card').forEach(k=>{
k.onpointermove=e=>{const r=k.getBoundingClientRect();k.style.setProperty('--x',e.clientX-r.left+'px');k.style.setProperty('--y',e.clientY-r.top+'px')};
k.onpointerleave=()=>k.style.setProperty('--x','-300px')});
function steps(){const s=$('#steps'),h=Math.max(0,Math.min(s.offsetHeight-16,innerHeight*.7-s.getBoundingClientRect().top));
s.style.setProperty('--p',h+'px');s.querySelectorAll('li').forEach(li=>li.classList.toggle('on',li.offsetTop<h))}
addEventListener('scroll',steps,{passive:true});steps();

const cv=$('#pcb'),g=cv.getContext('2d');let W,H,tr=[];
function size(){W=cv.width=cv.offsetWidth;H=cv.height=cv.offsetHeight;
tr=Array.from({length:Math.min(36,W/30|0)},()=>{let x=Math.random()*W,y=Math.random()*H,p=[[x,y]];
for(let i=0;i<4;i++){const d=(Math.random()<.5?-1:1)*(40+Math.random()*100);i%2?y+=d:x+=d;p.push([x,y])}
return{p,o:Math.random()*4,v:.4+Math.random()*.6}});draw(0)}
function draw(ms){g.clearRect(0,0,W,H);for(const{p,o,v}of tr){g.strokeStyle='#262b33';g.lineWidth=1.5;g.beginPath();p.forEach(q=>g.lineTo(...q));g.stroke();
const e=p[4];g.beginPath();g.arc(e[0],e[1],3,0,7);g.stroke();
const f=(ms/1000*v+o)%4,i=f|0,k=f-i,a=p[i],z=p[i+1];g.fillStyle=o>2?'#3d7bff':'#3ef0ff';g.beginPath();g.arc(a[0]+(z[0]-a[0])*k,a[1]+(z[1]-a[1])*k,3,0,7);g.fill()}}
addEventListener('resize',size);size();
if(!calm)(function loop(ms){if(scrollY<H)draw(ms);requestAnimationFrame(loop)})(0);;
(()=>{if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
const c=document.getElementById('net'),x=c.getContext('2d'),m={x:-999,y:-999};let W,H;
const size=()=>{W=c.width=innerWidth;H=c.height=innerHeight;};
size();addEventListener('resize',size);
addEventListener('pointermove',e=>{m.x=e.clientX;m.y=e.clientY;document.getElementById('glow').style.translate=m.x+'px '+m.y+'px'});
const sc=()=>{document.getElementById('prog').style.transform=`scaleX(${scrollY/(document.documentElement.scrollHeight-innerHeight||1)})`;
document.querySelectorAll('[data-s]').forEach(e=>e.style.transform=`translateX(${scrollY*e.dataset.s}px)`)};
addEventListener('scroll',sc,{passive:true});sc();
document.querySelectorAll('.card,.btn').forEach(e=>{const card=e.classList.contains('card');
e.addEventListener('pointermove',v=>{const r=e.getBoundingClientRect(),dx=(v.clientX-r.left)/r.width-.5,dy=(v.clientY-r.top)/r.height-.5;
if(card){e.style.transitionDelay='0s';e.style.transition='transform .1s';e.style.transform=`perspective(600px) rotateY(${dx*16}deg) rotateX(${-dy*16}deg) scale(1.04)`}else e.style.translate=`${dx*14}px ${dy*10}px`});
e.addEventListener('pointerleave',()=>{e.style.translate='';if(card)e.style.transform=''})});
})();
