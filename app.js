// Bonnetjes delen — versie voor GitHub Pages met Supabase als backend.
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=new Intl.NumberFormat('nl-BE',{style:'currency',currency:'EUR'});
const eur=n=>fmt.format(Math.round((+n||0)*100)/100);
const uuid=()=>crypto.randomUUID();
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const dShow=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return s||'';const[y,m,d]=s.split('-');return `${+d}/${+m}/${y}`};
const num=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:0};
const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
const I={
 back:'<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
 cam:'<svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/></svg>',
 img:'<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
 pen:'<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
 x:'<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
 arr:'<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
 down:'<svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="m6 9 6 6 6-6"/></svg>'
};
const BUCKET='bonnetjes';
const pageUrl=()=>location.origin+location.pathname;

const S={sb:null,me:null,view:'boot',authTab:'in',groups:[],g:null,members:[],names:{},fams:[],events:[],receipts:[],tab:'bon',draft:null,blob:null,ch:null,loaded:false};
const famName=id=>S.fams.find(f=>f.id===id)?.name||'Onbekend gezin';
const myFam=()=>S.fams.find(f=>(f.members||[]).includes(S.me));
const curGroup=()=>S.groups.find(g=>g.id===S.g);
const curEv=()=>{const h=location.hash.slice(1);return h.startsWith('ev-')?S.events.find(e=>e.id===h.slice(3)):null};
const recs=ev=>S.receipts.filter(r=>r.eventId===ev.id).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.at||'').localeCompare(a.at||''));
const itemsSum=r=>(r.items||[]).reduce((s,i)=>s+num(i.p),0);
const errMsg=e=>e?.message||String(e||'onbekende fout');

function toast(t){const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>e.style.display='none',4000)}

/* ---------- database ---------- */
const evToDb=e=>({id:e.id,group_id:S.g,name:e.name,date:e.date||null,fams:e.fams||[],heads:e.heads||{},closed:!!e.closed});
const rToDb=r=>({id:r.id,group_id:S.g,event_id:r.eventId,shop:r.shop||'',date:r.date||null,paid_by:r.paidBy||null,total:r.total,items:r.items||[],photo:r.photo||null});
const rFromDb=r=>({id:r.id,eventId:r.event_id,shop:r.shop,date:r.date,paidBy:r.paid_by,total:r.total==null?null:num(r.total),items:r.items||[],photo:r.photo,at:r.created_at});
async function up(table,row){const{error}=await S.sb.from(table).upsert(row);if(error){toast('Opslaan lukte niet: '+errMsg(error));return false}await loadGroup();return true}
async function rm(table,id){const{error}=await S.sb.from(table).delete().eq('id',id);if(error){toast('Verwijderen lukte niet: '+errMsg(error));return false}await loadGroup();return true}

async function loadGroups(){
  const{data,error}=await S.sb.from('groups').select('id,name,join_code,created_by').order('name');
  if(error){S.view='err';S.err=errMsg(error);render();return}
  S.groups=data||[];
}
async function loadGroup(){
  const g=S.g;if(!g)return;
  const[m,f,e,r]=await Promise.all([
    S.sb.from('group_members').select('user_id').eq('group_id',g),
    S.sb.from('families').select('*').eq('group_id',g).order('name'),
    S.sb.from('events').select('*').eq('group_id',g),
    S.sb.from('receipts').select('*').eq('group_id',g)]);
  const bad=[m,f,e,r].find(x=>x.error);if(bad){toast('Laden lukte niet: '+errMsg(bad.error));return}
  if(g!==S.g)return;
  S.members=m.data.map(x=>x.user_id);
  if(S.members.length){const p=await S.sb.from('profiles').select('id,name').in('id',S.members);(p.data||[]).forEach(x=>S.names[x.id]=x.name||'Iemand')}
  S.fams=f.data;S.events=e.data;S.receipts=r.data.map(rFromDb);S.loaded=true;
  render();if(S.draft&&!busy)drawEditor();
}
let reloadT;
function reloadSoon(){clearTimeout(reloadT);reloadT=setTimeout(loadGroup,400)}
function listen(){
  if(S.ch)S.sb.removeChannel(S.ch);
  S.ch=S.sb.channel('groep-'+S.g);
  for(const t of['families','events','receipts','group_members'])S.ch.on('postgres_changes',{event:'*',schema:'public',table:t},reloadSoon);
  S.ch.subscribe();
}
async function openGroup(id){
  S.g=id;store.set('bonnetjes.groep',id);S.loaded=false;S.fams=[];S.events=[];S.receipts=[];
  S.view='app';render();listen();await loadGroup();
}

/* ---------- verdeling ---------- */
function weightsFor(item,ev){
  if(item.a&&Object.keys(item.a).length)return item.a;
  const w={};(ev.fams||[]).forEach(f=>w[f]=num(ev.heads?.[f])||1);return w;
}
function settle(ev){
  const rs=recs(ev),fams=[...ev.fams||[]],paid={},share={};
  const add=f=>{if(!fams.includes(f))fams.push(f)};
  rs.forEach(r=>{if(r.paidBy)add(r.paidBy);(r.items||[]).forEach(i=>Object.keys(weightsFor(i,ev)).forEach(add))});
  fams.forEach(f=>{paid[f]=0;share[f]=0});
  let total=0;
  rs.forEach(r=>{const s=itemsSum(r);total+=s;if(r.paidBy)paid[r.paidBy]+=s;
    (r.items||[]).forEach(i=>{const w=weightsFor(i,ev),W=Object.values(w).reduce((a,b)=>a+num(b),0);if(!W)return;
      for(const f in w)share[f]+=num(i.p)*num(w[f])/W})});
  const rows=fams.map(f=>({f,paid:paid[f],share:share[f],bal:Math.round((paid[f]-share[f])*100)}));
  const deb=rows.filter(r=>r.bal<0).map(r=>({f:r.f,c:-r.bal})).sort((a,b)=>b.c-a.c);
  const cre=rows.filter(r=>r.bal>0).map(r=>({f:r.f,c:r.bal})).sort((a,b)=>b.c-a.c);
  const tr=[];let i=0,j=0;
  while(i<deb.length&&j<cre.length){const c=Math.min(deb[i].c,cre[j].c);if(c>0)tr.push({from:deb[i].f,to:cre[j].f,c:c/100});deb[i].c-=c;cre[j].c-=c;if(!deb[i].c)i++;if(!cre[j].c)j++}
  return{rows,tr,total,count:rs.length};
}

/* ---------- weergave ---------- */
function render(){
  if(S.draft)return;
  const m=$('#main'),who=$('#who');
  who.hidden=S.view!=='app';
  if(S.view==='app')who.innerHTML=esc(curGroup()?.name||'Groep')+I.down;
  if(S.view==='setup')return m.innerHTML=setupView();
  if(S.view==='err')return m.innerHTML=`<div class="msg err">${esc(S.err)}</div>`;
  if(S.view==='auth')return m.innerHTML=authView();
  if(S.view==='reset')return m.innerHTML=resetView();
  if(S.view==='nogroup')return m.innerHTML=noGroupView();
  if(S.view!=='app')return m.innerHTML='<p class="muted">Laden…</p>';
  if(!S.loaded)return m.innerHTML='<p class="muted">Laden…</p>';
  const ev=curEv();
  if(location.hash.startsWith('#ev-')&&!ev)return m.innerHTML='<div class="empty"><b>Activiteit niet gevonden</b><a href="#" class="btn">Naar overzicht</a></div>';
  m.innerHTML=ev?evView(ev):home();
}
function setupView(){
  return `<div class="msg err"><b>Nog niet ingesteld.</b> Vul in <code>config.js</code> de Project URL en de anon key van je Supabase-project in. De stappen staan in de README van de repository.</div>`;
}
function authView(){
  const up=S.authTab==='up',join=new URLSearchParams(location.search).get('join');
  return `<div class="auth">
   ${join?'<div class="msg">Je bent uitgenodigd voor een groep. Meld je aan of maak een account; daarna word je automatisch lid.</div>':''}
   <div class="tabs" role="tablist"><button type="button" role="tab" data-at="in" aria-selected="${!up}">Aanmelden</button><button type="button" role="tab" data-at="up" aria-selected="${up}">Account maken</button></div>
   <form id="authForm">
    ${up?'<label class="f" for="aName">Je naam</label><input id="aName" autocomplete="name" required placeholder="Voornaam">':''}
    <label class="f" for="aMail">E-mail</label><input id="aMail" type="email" autocomplete="email" required>
    <label class="f" for="aPass">Wachtwoord</label><input id="aPass" type="password" autocomplete="${up?'new-password':'current-password'}" minlength="6" required>
    <button class="btn pri" id="aGo">${up?'Account maken':'Aanmelden'}</button>
   </form>
   ${up?'':'<p style="margin:12px 0 0"><button type="button" class="link" data-act="forgot">Wachtwoord vergeten?</button></p>'}
  </div>`;
}
function resetView(){
  return `<div class="auth"><h2>Nieuw wachtwoord</h2><form id="resetForm"><label class="f" for="rPass">Nieuw wachtwoord</label><input id="rPass" type="password" autocomplete="new-password" minlength="6" required><button class="btn pri">Opslaan</button></form></div>`;
}
function noGroupView(){
  return `<h2>Welkom${S.names[S.me]?', '+esc(S.names[S.me]):''}</h2>
  <p style="max-width:60ch">Een groep is de vriendenkring of familie waarmee je kosten deelt. Maak er een en stuur de uitnodiging door, of word lid met de code die je kreeg.</p>
  <div class="two">
   <form class="card" id="newGroupForm"><b>Nieuwe groep</b><label class="f" for="ngName">Naam</label><input id="ngName" placeholder="Vrienden van de Kempen" required><button class="btn pri">Groep maken</button></form>
   <form class="card" id="joinForm"><b>Ik heb een code</b><label class="f" for="jCode">Code</label><input id="jCode" placeholder="A1B2C3D4" autocapitalize="characters" required><button class="btn pri">Lid worden</button></form>
  </div>
  <p style="margin-top:24px"><button type="button" class="link" data-act="logout">Afmelden</button></p>`;
}
function home(){
  const mf=myFam();
  const evs=[...S.events].sort((a,b)=>(a.closed-b.closed)||(b.date||'').localeCompare(a.date||''));
  return `${!mf?`<div class="msg">Je hoort nog bij geen gezin. ${S.fams.length?'Open je gezin hieronder en vink jezelf aan, of maak een nieuw gezin.':'Maak eerst je gezin aan.'}</div>`:''}
  <div class="bar" style="margin-top:0"><h2>Activiteiten</h2><button class="btn pri" data-act="newEv">Nieuwe activiteit</button></div>
  ${evs.length?`<div class="grid">${evs.map(e=>{const s=settle(e);return `<a class="card" href="#ev-${esc(e.id)}"><b>${esc(e.name)}</b><span class="m">${esc(dShow(e.date))} · ${s.count} bonnetje${s.count==1?'':'s'}</span><div class="amt">${eur(s.total)}</div>${e.closed?'<span class="tag">Afgesloten</span>':'<span class="tag on">Loopt</span>'}${(e.fams||[]).map(f=>`<span class="tag">${esc(famName(f))}</span>`).join('')}</a>`}).join('')}</div>`
   :`<div class="empty"><b>Nog geen activiteiten</b>Maak er een voor je feestje, weekend of vakantie en kies welke gezinnen meedoen.</div>`}
  <div class="bar"><h2>Gezinnen</h2><button class="btn" data-act="newFam">Nieuw gezin</button></div>
  ${S.fams.length?`<div class="grid">${S.fams.map(f=>`<button class="card" data-act="editFam" data-id="${esc(f.id)}"><b>${esc(f.name)}${f===mf?' <span class="tag on">Jouw gezin</span>':''}</b><span class="m">${(f.members||[]).length?esc((f.members||[]).map(id=>S.names[id]||'Iemand').join(', ')):'Nog geen leden'}</span></button>`).join('')}</div>`
   :`<div class="empty"><b>Nog geen gezinnen</b>Een gezin is een groep mensen die samen betaalt, bijvoorbeeld “Familie Peeters”.</div>`}
  <p class="muted" style="margin-top:24px">${S.members.length} ${S.members.length==1?'lid':'leden'} in deze groep. Nodig anderen uit via de knop met de groepsnaam bovenaan.</p>`;
}
function evView(ev){
  const s=settle(ev),rs=recs(ev);
  return `<a class="back" href="#">${I.back} Alle activiteiten</a>
  <div class="evhead"><h2>${esc(ev.name)}</h2><button class="btn sm" data-act="editEv">${I.pen} Aanpassen</button></div>
  <div class="muted">${esc(dShow(ev.date))} · ${(ev.fams||[]).map(f=>esc(famName(f))+' ('+(num(ev.heads?.[f])||1)+')').join(', ')||'nog geen gezinnen gekozen'}</div>
  ${ev.closed?'<div class="msg" style="margin-top:12px">Deze activiteit is afgesloten. Je kan nog wel bonnetjes aanpassen.</div>':''}
  <div class="scan"><div class="t"><b>Nieuw bonnetje</b><span class="muted">Neem een foto; Claude leest product, aantal en prijs uit.</span></div>
   <button class="btn pri big" data-act="cam">${I.cam} Scannen</button>
   <button class="btn" data-act="gal">${I.img} Uit galerij</button>
   <button class="btn" data-act="manual">Zonder foto</button></div>
  <div class="tabs" role="tablist"><button role="tab" data-tab="bon" aria-selected="${S.tab==='bon'}">Bonnetjes (${rs.length})</button><button role="tab" data-tab="af" aria-selected="${S.tab==='af'}">Afrekening</button></div>
  ${S.tab==='bon'?bonList(rs):afr(s)}`;
}
function bonList(rs){
  if(!rs.length)return '<div class="empty"><b>Nog geen bonnetjes</b>Scan het eerste bonnetje hierboven.</div>';
  return `<div class="grid">${rs.map(r=>{const own=(r.items||[]).filter(i=>i.a&&Object.keys(i.a).length).length;const t=itemsSum(r);
   return `<button class="slip" data-act="openR" data-id="${esc(r.id)}"><div class="row"><b>${esc(r.shop||'Bonnetje')}</b><span class="amt">${eur(t)}</span></div>
   <div class="m">${esc(dShow(r.date))} · betaald door ${esc(r.paidBy?famName(r.paidBy):'?')}</div>
   <div class="m">${(r.items||[]).length} lijnen · ${own?own+' apart verdeeld':'alles gedeeld'}${r.total!=null&&Math.abs(num(r.total)-t)>0.01?' · <span class="warn">wijkt af van totaal '+eur(r.total)+'</span>':''}</div></button>`}).join('')}</div>`;
}
function afr(s){
  if(!s.count)return '<div class="empty"><b>Nog niets af te rekenen</b>Zodra er bonnetjes zijn, zie je hier wie wat moet betalen.</div>';
  const max=Math.max(...s.rows.map(r=>Math.abs(r.bal)),1);
  return `<div class="muted">Totaal uitgegeven</div><div class="big">${eur(s.total)}</div>
  <h2>Wie betaalt wie</h2>
  ${s.tr.length?s.tr.map(t=>`<div class="tr"><b>${esc(famName(t.from))}</b>${I.arr}<b>${esc(famName(t.to))}</b><span class="a">${eur(t.c)}</span></div>`).join(''):'<div class="msg">Alles staat gelijk: niemand moet iets betalen.</div>'}
  <button class="btn sm" data-act="copy" style="margin-top:6px">Kopieer afrekening</button>
  <h2>Per gezin</h2>
  <div class="bal">${s.rows.map(r=>{const p=Math.abs(r.bal)/max*100;return `<div class="fam"><div class="top"><b>${esc(famName(r.f))}</b><span class="s ${r.bal<0?'negc':'pos'}">${r.bal<0?'moet '+eur(-r.bal/100):r.bal>0?'krijgt '+eur(r.bal/100):'staat gelijk'}</span></div>
   <div class="nums"><span>Betaald ${eur(r.paid)}</span><span>Aandeel ${eur(r.share)}</span></div>
   <div class="track"><div class="l">${r.bal<0?`<i style="width:${p}%"></i>`:''}</div><div class="r">${r.bal>0?`<i style="width:${p}%"></i>`:''}</div></div></div>`}).join('')}</div>
  <p class="muted">Lijnen die op “Iedereen” staan, worden verdeeld volgens het aantal personen per gezin (aan te passen via Aanpassen).</p>`;
}
function copyText(ev){
  const s=settle(ev);
  return [`Afrekening ${ev.name} (${dShow(ev.date)})`,`Totaal: ${eur(s.total)}`,'',...s.rows.map(r=>`${famName(r.f)}: betaald ${eur(r.paid)}, aandeel ${eur(r.share)}`),'',...(s.tr.length?s.tr.map(t=>`${famName(t.from)} betaalt ${eur(t.c)} aan ${famName(t.to)}`):['Niemand moet iets betalen.'])].join('\n');
}
async function copy(t,ok){try{await navigator.clipboard.writeText(t);toast(ok)}catch{toast('Kopiëren lukte niet')}}

/* ---------- dialogen ---------- */
const dlg=$('#dlg'),dform=$('#dlgForm');
function openDlg(title,body,foot){dform.innerHTML=`<div class="dh"><h3>${esc(title)}</h3><button class="ico" type="button" data-act="closeDlg" aria-label="Sluiten">${I.x}</button></div><div class="db">${body}</div><div class="df">${foot}</div>`;if(!dlg.open)dlg.showModal()}
function groupDlg(){
  const g=curGroup(),link=pageUrl()+'?join='+encodeURIComponent(g.join_code);
  openDlg('Groep',
   `<label class="f" for="gName">Naam van de groep</label><input id="gName" value="${esc(g.name)}">
    <label class="f">Uitnodigen</label><p class="muted" style="margin:0">Stuur deze link of code naar wie mee mag doen.</p>
    <div class="code">${esc(g.join_code)}</div>
    <div class="chips"><button type="button" class="btn sm" data-act="copyLink">Kopieer uitnodigingslink</button><button type="button" class="btn sm" data-act="newCode">Nieuwe code</button></div>
    <input type="hidden" id="gLink" value="${esc(link)}">
    <label class="f" for="pName">Je eigen naam</label><input id="pName" value="${esc(S.names[S.me]||'')}">
    ${S.groups.length>1?`<label class="f">Andere groep openen</label>${S.groups.map(x=>`<button type="button" class="grp ${x.id===S.g?'on':''}" data-act="switchG" data-id="${esc(x.id)}"><span>${esc(x.name)}</span></button>`).join('')}`:''}
    <div class="chips" style="margin-top:16px"><button type="button" class="btn sm" data-act="otherGroup">Nieuwe groep of code</button><button type="button" class="btn sm" data-act="leave">Groep verlaten</button><button type="button" class="btn sm" data-act="logout">Afmelden</button></div>`,
   `<button class="btn" type="button" data-act="closeDlg">Sluiten</button><button class="btn pri" type="button" data-act="saveGroup">Opslaan</button>`);
}
function evDlg(ev){
  const mf=myFam(),e=ev||{fams:mf?[mf.id]:[],heads:{},date:today(),name:''};
  openDlg(ev?'Activiteit aanpassen':'Nieuwe activiteit',
   `<label class="f" for="evName">Naam</label><input id="evName" value="${esc(e.name)}" placeholder="Weekend Ardennen" required>
    <label class="f" for="evDate">Datum</label><input id="evDate" type="date" value="${esc(e.date||'')}">
    <label class="f">Welke gezinnen doen mee? (en met hoeveel personen)</label>
    ${S.fams.length?`<div class="pick">${S.fams.map(f=>`<label><input type="checkbox" name="evf" value="${esc(f.id)}" ${(e.fams||[]).includes(f.id)?'checked':''}><span>${esc(f.name)}</span><input type="number" min="0" step="1" inputmode="numeric" data-heads="${esc(f.id)}" aria-label="Personen ${esc(f.name)}" value="${num(e.heads?.[f.id])||Math.max(1,(f.members||[]).length)}"></label>`).join('')}</div>`:'<p class="muted">Maak eerst gezinnen aan op het overzicht.</p>'}
    ${ev?`<div class="pick" style="margin-top:14px"><label><input type="checkbox" id="evClosed" ${e.closed?'checked':''}><span>Afgesloten (afgerekend)</span></label></div>`:''}`,
   `${ev?'<button type="button" class="btn del" data-act="delEv">Verwijderen</button><span class="sp"></span>':''}<button class="btn" type="button" data-act="closeDlg">Annuleren</button><button class="btn pri" type="button" data-act="saveEv">Opslaan</button>`);
  dform.dataset.id=ev?.id||'';
}
async function saveEv(){
  const name=$('#evName').value.trim();if(!name){$('#evName').focus();return}
  const id=dform.dataset.id||uuid(),old=S.events.find(e=>e.id===id)||{};
  const fams=[...dform.querySelectorAll('[name=evf]:checked')].map(c=>c.value),heads={};
  dform.querySelectorAll('[data-heads]').forEach(i=>{if(fams.includes(i.dataset.heads))heads[i.dataset.heads]=Math.max(0,num(i.value))||1});
  if(await up('events',evToDb({...old,id,name,date:$('#evDate').value||today(),fams,heads,closed:!!$('#evClosed')?.checked}))){dlg.close();if(!old.id)location.hash='ev-'+id}
}
let famDraft=null;
function famDlg(f){
  famDraft=f?{...f,members:[...(f.members||[])]}:{id:uuid(),name:'',members:myFam()?[]:[S.me]};
  const inOther=id=>S.fams.find(x=>x.id!==famDraft.id&&(x.members||[]).includes(id));
  openDlg(f?'Gezin':'Nieuw gezin',
   `<label class="f" for="fName">Naam</label><input id="fName" value="${esc(famDraft.name)}" placeholder="Familie Peeters" required>
    <label class="f">Wie hoort bij dit gezin?</label>
    <div class="pick">${S.members.map(id=>{const o=inOther(id);return `<label><input type="checkbox" name="fm" value="${esc(id)}" ${famDraft.members.includes(id)?'checked':''}><span>${esc(S.names[id]||'Iemand')}${id===S.me?' (jij)':''}</span>${o?`<span class="muted" style="flex:none">nu: ${esc(o.name)}</span>`:''}</label>`}).join('')}</div>
    <p class="muted">Iemand hoort bij één gezin; wie je aanvinkt, verhuist uit een ander gezin. Kinderen zonder account hoeven er niet bij: het aantal personen stel je per activiteit in.</p>`,
   `${f?'<button type="button" class="btn del" data-act="delFam">Verwijderen</button><span class="sp"></span>':''}<button class="btn" type="button" data-act="closeDlg">Annuleren</button><button class="btn pri" type="button" data-act="saveFam">Opslaan</button>`);
}
async function saveFam(){
  const name=$('#fName').value.trim();if(!name){$('#fName').focus();return}
  const members=[...dform.querySelectorAll('[name=fm]:checked')].map(c=>c.value);
  for(const o of S.fams)if(o.id!==famDraft.id&&(o.members||[]).some(m=>members.includes(m))){
    const{error}=await S.sb.from('families').update({members:o.members.filter(m=>!members.includes(m))}).eq('id',o.id);
    if(error){toast('Opslaan lukte niet: '+errMsg(error));return}}
  if(await up('families',{id:famDraft.id,group_id:S.g,name,members}))dlg.close();
}

/* ---------- bonnetje bewerken ---------- */
const ed=$('#ed'),eb=$('#edBody');
let photoUrl='',busy=0;
function openEditor(d){S.draft=d;ed.classList.add('on');document.body.style.overflow='hidden';drawEditor()}
function closeEditor(){S.draft=null;S.blob=null;busy=0;ed.classList.remove('on');document.body.style.overflow='';if(photoUrl.startsWith('blob:'))URL.revokeObjectURL(photoUrl);photoUrl='';render()}
async function signedPhoto(d){
  const{data}=await S.sb.storage.from(BUCKET).createSignedUrl(d.photo,3600);
  if(data?.signedUrl&&S.draft===d&&!photoUrl){photoUrl=data.signedUrl;drawEditor()}
}
function drawEditor(){
  const d=S.draft,ev=S.events.find(e=>e.id===d.eventId);if(!ev){closeEditor();return}
  $('#edTitle').textContent=d.shop||'Bonnetje';
  if(d.photo&&!photoUrl)signedPhoto(d);
  const fams=[...new Set([...(ev.fams||[]),...(d.paidBy?[d.paidBy]:[])])];
  eb.innerHTML=`${photoUrl||d.status?`<div class="ph">${photoUrl?`<button type="button" data-act="zoom" aria-label="Foto vergroten"><img src="${esc(photoUrl)}" alt=""></button>`:''}<div class="st" id="edStatus">${d.status||''}</div></div>`:''}
   <div class="three">
    <div><label class="f" for="eShop">Winkel</label><input id="eShop" value="${esc(d.shop)}" placeholder="Winkel"></div>
    <div><label class="f" for="eDate">Datum</label><input id="eDate" type="date" value="${esc(d.date||'')}"></div>
    <div><label class="f" for="ePaid">Betaald door</label><select id="ePaid">${fams.map(f=>`<option value="${esc(f)}" ${f===d.paidBy?'selected':''}>${esc(famName(f))}</option>`).join('')}</select></div>
   </div>
   <label class="f">Producten · tik op een gezin om aan te duiden wie het nam</label>
   <div class="items" id="items">${d.items.map((it,k)=>itemHtml(it,k,ev)).join('')}</div>
   <button type="button" class="btn sm" data-act="addIt" style="margin-top:10px">Lijn toevoegen</button>
   <div class="sum" id="sumBox"></div>
   ${!d.isNew?'<button type="button" class="btn del sm" data-act="delR" style="margin-top:18px">Bonnetje verwijderen</button>':''}`;
  drawSum();
}
function itemHtml(it,k,ev){
  const all=!it.a||!Object.keys(it.a).length;
  return `<div class="it" data-k="${k}"><div class="l1">
   <input class="n" data-f="n" value="${esc(it.n)}" placeholder="Product" aria-label="Product">
   <input class="q" data-f="q" value="${esc(it.q)}" inputmode="decimal" aria-label="Aantal">
   <input class="p" data-f="p" value="${esc(it.p===''?'':String(it.p).replace('.',','))}" inputmode="decimal" placeholder="0,00" aria-label="Prijs">
   <button type="button" class="ico" data-act="rmIt" aria-label="Lijn verwijderen">${I.x}</button></div>
   <div class="chips"><button type="button" class="chip ${all?'on':''}" data-act="all">Iedereen</button>
   ${(ev.fams||[]).map(f=>`<button type="button" class="chip ${!all&&it.a[f]?'on':''}" data-act="fam" data-f="${esc(f)}">${esc(famName(f))}${!all&&it.a[f]&&it.w?' ×'+it.a[f]:''}</button>`).join('')}
   <button type="button" class="chip x" data-act="wt" aria-pressed="${!!it.w}">Verdeel in aantallen</button></div>
   ${it.w?`<div class="wts">${(ev.fams||[]).map(f=>`<label>${esc(famName(f))}<input type="number" min="0" step="1" inputmode="decimal" data-wf="${esc(f)}" value="${all?'':(it.a[f]||0)}" placeholder="0"></label>`).join('')}</div>`:''}</div>`;
}
function redrawItem(k){const ev=S.events.find(e=>e.id===S.draft.eventId);const el=eb.querySelector(`.it[data-k="${k}"]`);if(el)el.outerHTML=itemHtml(S.draft.items[k],k,ev);drawSum()}
function drawSum(){
  const d=S.draft,b=$('#sumBox');if(!b)return;const s=d.items.reduce((a,i)=>a+num(i.p),0);
  b.innerHTML=`<div style="flex:1 1 160px"><div class="muted">Som van de lijnen</div><b>${eur(s)}</b></div>
   <div style="flex:1 1 160px"><label class="f" for="eTot" style="margin-top:0">Totaal op bonnetje</label><input id="eTot" inputmode="decimal" value="${esc(d.total===''||d.total==null?'':String(d.total).replace('.',','))}" placeholder="0,00"></div>
   <div style="flex:1 1 100%" id="sumWarn">${warnTxt(s)}</div>`;
}
function warnTxt(s){const t=S.draft.total;return t!==''&&t!=null&&Math.abs(num(t)-s)>0.01?`<span class="warn">Verschil van ${eur(num(t)-s)} met het totaal: controleer prijzen of kortingen (korting = negatieve prijs).</span>`:''}
function newDraft(ev){const mf=myFam();return{id:uuid(),isNew:true,eventId:ev.id,shop:'',date:today(),paidBy:mf&&(ev.fams||[]).includes(mf.id)?mf.id:(ev.fams||[])[0]||'',total:'',items:[],photo:null,status:''}}
const blank=()=>({n:'',q:'1',p:'',a:null});
async function saveDraft(){
  const d=S.draft;if(busy){toast('Even wachten, het bonnetje wordt nog gelezen');return}
  const btn=$('#edSave');btn.disabled=true;
  try{
    if(S.blob){
      const path=`${S.g}/${d.id}.jpg`;
      const{error}=await S.sb.storage.from(BUCKET).upload(path,S.blob,{contentType:'image/jpeg',upsert:true});
      if(error)toast('Foto bewaren lukte niet; het bonnetje wordt wel opgeslagen');else{d.photo=path;S.blob=null}
    }
    const items=d.items.filter(i=>String(i.n).trim()||num(i.p)).map(i=>({n:String(i.n).trim(),q:String(i.q??'').trim(),p:Math.round(num(i.p)*100)/100,a:i.a&&Object.keys(i.a).length?i.a:null}));
    const r={...d,shop:d.shop.trim(),date:d.date||today(),total:d.total===''||d.total==null?null:Math.round(num(d.total)*100)/100,items};
    if(await up('receipts',rToDb(r))){S.tab='bon';closeEditor();toast('Bonnetje opgeslagen')}
  }finally{btn.disabled=false}
}
async function shrink(file,max=1600){
  const url=URL.createObjectURL(file);
  try{const img=new Image();img.src=url;await img.decode();
    const s=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');
    c.width=Math.round(img.naturalWidth*s);c.height=Math.round(img.naturalHeight*s);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return await new Promise(r=>c.toBlob(r,'image/jpeg',.85));
  }finally{URL.revokeObjectURL(url)}
}
const toB64=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]);r.onerror=rej;r.readAsDataURL(b)});
function setStatus(h){if(S.draft){S.draft.status=h;const e=$('#edStatus');if(e)e.innerHTML=h;else drawEditor()}}
async function readPhoto(file){
  const ev=curEv();if(!ev)return;
  const d=newDraft(ev);d.status='<span class="spin"></span>Foto verkleinen…';busy=1;openEditor(d);
  let blob=null;try{blob=await shrink(file)}catch{}
  if(!blob){busy=0;d.items.push(blank());setStatus('Deze foto kon niet gelezen worden. Vul het bonnetje zelf in.');drawEditor();return}
  S.blob=blob;photoUrl=URL.createObjectURL(blob);drawEditor();
  setStatus('<span class="spin"></span>Claude leest het bonnetje…');
  try{
    const{data,error}=await S.sb.functions.invoke('lees-bonnetje',{body:{image:await toB64(blob),media_type:'image/jpeg'}});
    if(error){let m='';try{m=(await error.context?.json?.())?.error||''}catch{}throw new Error(m||errMsg(error))}
    if(S.draft!==d)return;
    const its=Array.isArray(data?.items)?data.items:[];
    d.shop=String(data?.winkel||'');if(/^\d{4}-\d{2}-\d{2}$/.test(data?.datum||''))d.date=data.datum;
    d.total=num(data?.totaal)||'';
    d.items=its.map(i=>({n:String(i?.naam??''),q:String(i?.aantal??'1'),p:num(i?.prijs),a:null}));
    d.status=its.length?`${its.length} lijnen gelezen. Controleer ze en duid aan wie wat nam.`:'Er werden geen lijnen gevonden. Vul ze zelf in of probeer een scherpere foto.';
  }catch(e){
    if(S.draft!==d)return;
    d.status='Uitlezen lukte niet ('+esc(errMsg(e))+'). Vul de lijnen zelf in.';
  }
  if(!d.items.length)d.items.push(blank());
  busy=0;drawEditor();
}

/* ---------- acties ---------- */
document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-act],[data-tab],[data-at]');if(!t)return;
  if(t.dataset.at){S.authTab=t.dataset.at;render();return}
  if(t.dataset.tab){S.tab=t.dataset.tab;render();return}
  const a=t.dataset.act,ev=curEv(),d=S.draft;
  const it=t.closest('.it'),k=it?+it.dataset.k:-1;
  const sure=txt=>{if(t.dataset.sure)return true;t.dataset.sure=1;t.textContent=txt;return false};
  switch(a){
   case 'closeDlg':dlg.close();break;
   case 'forgot':{const m=$('#aMail')?.value.trim();if(!m){toast('Vul eerst je e-mailadres in');$('#aMail')?.focus();break}
     const{error}=await S.sb.auth.resetPasswordForEmail(m,{redirectTo:pageUrl()});toast(error?'Lukte niet: '+errMsg(error):'Je krijgt een mail om een nieuw wachtwoord te kiezen');break}
   case 'logout':if(dlg.open)dlg.close();await S.sb.auth.signOut();break;
   case 'copyLink':copy($('#gLink').value,'Uitnodigingslink gekopieerd');break;
   case 'newCode':{if(!sure('Zeker? De oude code werkt dan niet meer'))break;const{error}=await S.sb.rpc('new_join_code',{g:S.g});if(error){toast(errMsg(error));break}await loadGroups();groupDlg();break}
   case 'saveGroup':{const n=$('#gName').value.trim(),p=$('#pName').value.trim();
     if(n&&n!==curGroup().name){const{error}=await S.sb.from('groups').update({name:n}).eq('id',S.g);if(error){toast(errMsg(error));break}}
     if(p&&p!==S.names[S.me]){const{error}=await S.sb.from('profiles').update({name:p}).eq('id',S.me);if(error){toast(errMsg(error));break}S.names[S.me]=p}
     await loadGroups();dlg.close();render();break}
   case 'switchG':dlg.close();location.hash='';openGroup(t.dataset.id);break;
   case 'otherGroup':dlg.close();S.view='nogroup';render();break;
   case 'leave':{if(!sure('Zeker verlaten?'))break;const{error}=await S.sb.from('group_members').delete().eq('group_id',S.g).eq('user_id',S.me);if(error){toast(errMsg(error));break}dlg.close();await afterLogin();break}
   case 'newEv':evDlg();break;
   case 'editEv':evDlg(ev);break;
   case 'saveEv':saveEv();break;
   case 'delEv':{if(!sure('Zeker? Ook alle bonnetjes'))break;const id=dform.dataset.id;
     const paths=S.receipts.filter(r=>r.eventId===id&&r.photo).map(r=>r.photo);if(paths.length)await S.sb.storage.from(BUCKET).remove(paths);
     if(await rm('events',id)){dlg.close();location.hash=''}break}
   case 'newFam':famDlg();break;
   case 'editFam':famDlg(S.fams.find(f=>f.id===t.dataset.id));break;
   case 'saveFam':saveFam();break;
   case 'delFam':if(sure('Zeker verwijderen?')&&await rm('families',famDraft.id))dlg.close();break;
   case 'cam':$('#cam').click();break;
   case 'gal':$('#gal').click();break;
   case 'manual':if(ev){const n=newDraft(ev);n.items.push(blank());openEditor(n)}break;
   case 'openR':{const r=S.receipts.find(x=>x.id===t.dataset.id);if(r)openEditor({...r,isNew:false,shop:r.shop||'',total:r.total??'',items:(r.items||[]).map(i=>({...i,a:i.a?{...i.a}:null,w:!!i.a&&Object.values(i.a).some(v=>v!=1)})),status:''})}break;
   case 'copy':copy(copyText(ev),'Afrekening gekopieerd');break;
   case 'zoom':$('#zoomImg').src=photoUrl;$('#zoom').classList.add('on');break;
   case 'addIt':d.items.push(blank());drawEditor();eb.querySelector('.it:last-child .n')?.focus();break;
   case 'rmIt':d.items.splice(k,1);drawEditor();break;
   case 'all':d.items[k].a=null;redrawItem(k);break;
   case 'fam':{const i=d.items[k],f=t.dataset.f;if(!i.a||!Object.keys(i.a).length)i.a={[f]:1};else if(i.a[f])delete i.a[f];else i.a[f]=1;if(!Object.keys(i.a).length)i.a=null;redrawItem(k)}break;
   case 'wt':d.items[k].w=!d.items[k].w;redrawItem(k);break;
   case 'delR':if(sure('Zeker verwijderen?')){if(d.photo)await S.sb.storage.from(BUCKET).remove([d.photo]);if(await rm('receipts',d.id))closeEditor()}break;
  }
});
document.addEventListener('submit',async e=>{
  const f=e.target;if(f===dform){e.preventDefault();return}
  e.preventDefault();const btn=f.querySelector('button.pri');if(btn)btn.disabled=true;
  try{
    if(f.id==='authForm'){
      const email=$('#aMail').value.trim(),password=$('#aPass').value;
      if(S.authTab==='up'){
        const{data,error}=await S.sb.auth.signUp({email,password,options:{data:{name:$('#aName').value.trim()},emailRedirectTo:pageUrl()+location.search}});
        if(error)toast(errMsg(error));else if(!data.session)toast('Bijna klaar: bevestig je account via de mail die je kreeg');
      }else{const{error}=await S.sb.auth.signInWithPassword({email,password});if(error)toast(error.message==='Invalid login credentials'?'E-mail of wachtwoord klopt niet':errMsg(error))}
    }else if(f.id==='resetForm'){
      const{error}=await S.sb.auth.updateUser({password:$('#rPass').value});if(error)toast(errMsg(error));else{toast('Wachtwoord aangepast');await afterLogin()}
    }else if(f.id==='newGroupForm'){
      const{data,error}=await S.sb.rpc('create_group',{p_name:$('#ngName').value.trim()});if(error){toast(errMsg(error));return}
      await loadGroups();await openGroup(data.id);
    }else if(f.id==='joinForm'){await join($('#jCode').value)}
  }finally{if(btn)btn.disabled=false}
});
async function join(code){
  const{data,error}=await S.sb.rpc('join_group',{p_code:code.trim()});
  if(error){toast(error.message.includes('Onbekende code')?'Die code kennen we niet':errMsg(error));return false}
  await loadGroups();await openGroup(data);toast('Welkom in '+(curGroup()?.name||'de groep'));return true;
}
eb.addEventListener('input',e=>{
  const d=S.draft,el=e.target;if(!d)return;
  if(el.id==='eShop'){d.shop=el.value;$('#edTitle').textContent=el.value||'Bonnetje'}
  else if(el.id==='eDate')d.date=el.value;
  else if(el.id==='ePaid')d.paidBy=el.value;
  else if(el.id==='eTot'){d.total=el.value;$('#sumWarn').innerHTML=warnTxt(d.items.reduce((a,i)=>a+num(i.p),0))}
  else{const it=el.closest('.it');if(!it)return;const i=d.items[+it.dataset.k];
    if(el.dataset.f){i[el.dataset.f]=el.value;if(el.dataset.f==='p'){const s=d.items.reduce((a,x)=>a+num(x.p),0);$('#sumBox b').textContent=eur(s);$('#sumWarn').innerHTML=warnTxt(s)}}
    else if(el.dataset.wf){const a={};it.querySelectorAll('[data-wf]').forEach(x=>{const v=num(x.value);if(v>0)a[x.dataset.wf]=v});i.a=Object.keys(a).length?a:null;
      it.querySelectorAll('.chips .chip[data-f]').forEach(c=>{const f=c.dataset.f;c.classList.toggle('on',!!(i.a&&i.a[f]));c.textContent=famName(f)+(i.a&&i.a[f]?' ×'+i.a[f]:'')});
      it.querySelector('[data-act=all]').classList.toggle('on',!i.a)}}
});
eb.addEventListener('change',e=>{if(e.target.id==='ePaid'&&S.draft)S.draft.paidBy=e.target.value});
$('#edSave').onclick=saveDraft;
$('#edClose').onclick=closeEditor;
$('#zoomX').onclick=()=>$('#zoom').classList.remove('on');
$('#who').onclick=groupDlg;
for(const id of['#cam','#gal'])$(id).addEventListener('change',e=>{const f=e.target.files?.[0];e.target.value='';if(f)readPhoto(f)});
addEventListener('hashchange',()=>{S.tab='bon';render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.view==='app')reloadSoon()});

/* ---------- opstart ---------- */
async function afterLogin(){
  const p=await S.sb.from('profiles').select('name').eq('id',S.me).maybeSingle();
  if(p.data)S.names[S.me]=p.data.name;
  const params=new URLSearchParams(location.search),code=params.get('join');
  if(code){history.replaceState(null,'',pageUrl()+location.hash);if(await join(code))return}
  await loadGroups();if(S.view==='err')return;
  const last=store.get('bonnetjes.groep'),g=S.groups.find(x=>x.id===last)||S.groups[0];
  if(g)await openGroup(g.id);else{S.view='nogroup';render()}
}
function boot(){
  const C=window.BONNETJES_CONFIG||{};
  if(!C.supabaseUrl||!C.supabaseKey||!window.supabase?.createClient){S.view='setup';render();return}
  S.sb=window.supabase.createClient(C.supabaseUrl,C.supabaseKey);
  S.sb.auth.onAuthStateChange((event,session)=>{
    // Geen Supabase-aanroepen rechtstreeks in deze callback: eerst loskoppelen.
    setTimeout(async()=>{
      if(event==='PASSWORD_RECOVERY'){S.view='reset';render();return}
      const id=session?.user?.id||null;
      if(!id){S.me=null;S.groups=[];S.g=null;if(S.ch){S.sb.removeChannel(S.ch);S.ch=null}if(S.draft)closeEditor();S.view='auth';render();return}
      if(id===S.me&&S.view!=='auth'&&S.view!=='boot')return;
      S.me=id;await afterLogin();
    },0);
  });
}
boot();
}
