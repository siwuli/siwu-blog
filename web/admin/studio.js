'use strict'
const Q=(s,el=document)=>el.querySelector(s),A=(s,el=document)=>[...el.querySelectorAll(s)],view=Q('#view'),dlg=Q('#popup')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const paths={home:'M3 10L12 3L21 10V21H14V14H10V21H3Z',film:'M3 4H21V20H3ZM7 4V20M17 4V20M3 9H7M3 15H7M17 9H21M17 15H21',theme:'M12 3A9 9 0 1 0 12 21A9 9 0 0 0 12 3M12 3V21M12 7H16M12 12H20M12 17H16',links:'M6 3H18V21L12 17L6 21Z',album:'M3 4H21V20H3ZM3 17L9 11L14 16L17 13L21 17M14 8H15',users:'M10 4A4 4 0 1 1 9.99 4M3 20V18Q3 14 10 14Q17 14 17 18V20M17 4Q23 8 17 12M19 15Q22 16 22 20',account:'M12 3L20 6V12Q20 17 12 21Q4 17 4 12V6ZM9 12L11 14L15 10',menu:'M3 5H21M3 12H21M3 19H21',exit:'M10 3H4V21H10M10 12H21M17 8L21 12L17 16',up:'M5 15L12 8L19 15',down:'M5 9L12 16L19 9',del:'M3 6H21M6 6L7 21H17L18 6M9 6V3H15V6M10 10V17M14 10V17',add:'M4 12H20M12 4V20',edit:'M4 20L5 15L17 3L21 7L9 19ZM14 6L18 10',save:'M4 12L10 18L21 6',day:'M12 7A5 5 0 1 0 12.01 7M12 1V3M12 21V23M1 12H3M21 12H23M4 4L5 5M19 19L20 20M20 4L19 5M5 19L4 20',night:'M20 15A9 9 0 0 1 9 4A9 9 0 1 0 20 15Z'}
const ic=n=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[n]}"/></svg>`
const btn=(a,text,c='',attr='')=>`<button type="button" class="${c}" data-a="${a}" ${attr}>${text}</button>`
const mini=(a,icon,label,off=false)=>btn(a,ic(icon),'icon '+(icon==='del'?'danger':''),`title="${label}" aria-label="${label}" ${off?'disabled':''}`)
const field=(k,label,v='',len=80,type='text',attr='required')=>`<label class="field">${label}${type==='area'?`<textarea rows="2" name="${k}" maxlength="${len}" ${attr}>${esc(v)}</textarea>`:`<input type="${type}" name="${k}" value="${esc(v)}" maxlength="${len}" ${attr}>`}</label>`
const tip=t=>`<small>${esc(t)}</small>`,empty=t=>`<div class="empty">${esc(t)}</div>`,tag=t=>`<span class="tag">${esc(t)}</span>`
const src=(id,size='thumb')=>'/api/siwu/images/'+encodeURIComponent(id)+'?size='+size
const photo=(id,c='thumb',size='thumb')=>id?`<img class="${c}" loading="lazy" src="${src(id,size)}" alt="">`:''
const list={home:['首页内容','Home','/'],film:['滚动相册','Snapshots','/#film'],music:['首页音乐','Music','/'],theme:['日夜壁纸','Wallpaper','/'],links:['站点书签','Bookmarks','/booknav/'],album:['相册素材','Library','/album/'],users:['注册用户','Members',''],account:['账号设置','Account','/account/']}
const tabgroup={home:'站点内容',album:'素材管理',users:'系统'}
let user,images=[],saved={},draft={},cur='home',group=0,period='day',mode='day',busy=false,timer,formAction,query='',album='',scope='all',linkSearch=''
const key=()=>cur==='film'?'home':cur
const dirty=k=>JSON.stringify(saved[k])!==JSON.stringify(draft[k])
const changed=()=>Object.keys(saved).some(dirty)
const find=id=>images.find(x=>x.id===id)
const set=(k,v)=>{saved[k]=structuredClone(v);draft[k]=structuredClone(v)}
const endpoints={home:'homepage',links:'links',theme:'theme'}
function notify(t,bad=false){const n=Q('#notice');n.textContent=t;n.classList.toggle('bad',bad);n.hidden=false;clearTimeout(timer);timer=setTimeout(()=>n.hidden=true,bad?6000:3000)}
async function api(path,method='GET',data){
 const isFile=data instanceof Blob
 const r=await fetch('/api/siwu/'+path,{method,cache:'no-store',headers:data?{'Content-Type':isFile?data.type:'application/json'}:{},body:isFile?data:JSON.stringify(data)})
 const result=await r.json().catch(()=>({}))
 if(!r.ok)throw Error(result.error||(r.status===413?'文件太大':r.status===401?'登录已过期，请重新登录':'请求未完成，状态码 '+r.status))
 return result
}
async function allImages(){
 const all=[]
 for(;;){const d=await api('images?limit=300&offset='+all.length);if(!d.images.length||all.some(a=>a.id===d.images[0].id))break;all.push(...d.images);if(all.length>=d.total)break}
 return all
}
function pop(title,html,label,action,kind=''){
 Q('#editor h2').textContent=title;Q('#formBody').innerHTML=html;Q('#formError').textContent=''
 Q('#submit').textContent=label||'';Q('#submit').hidden=!label;Q('#submit').className='primary '+(kind==='danger'?'danger':'')
 dlg.className=kind==='wide'?'wide':'';formAction=action
 Q('.dlgEnd [data-close]').textContent=label?'取消':'关闭'
 if(!dlg.open)dlg.showModal()
 dlg.scrollTop=0
}
function confirmAction(title,text,ok,fn,kind='danger'){pop(title,`<p>${esc(text)}</p>`,ok,fn,kind)}
Q('#editor').onsubmit=async e=>{
 e.preventDefault();if(!formAction||busy)return
 const obj=Object.fromEntries(new FormData(e.target));for(const k in obj)if(!k.toLowerCase().includes('password'))obj[k]=obj[k].trim()
 busy=true;Q('#submit').disabled=true
 try{await formAction(obj);dlg.close()}catch(err){Q('#formError').textContent=err.message}
 finally{Q('#submit').disabled=false;busy=false;status()}
}
dlg.oncancel=e=>{if(busy)e.preventDefault()}
A('[data-close]').forEach(x=>x.onclick=()=>{if(!busy)dlg.close()})
function status(){
 for(const a of A('nav a'))a.classList.toggle('dirty',dirty(a.dataset.page==='film'?'home':a.dataset.page))
 const node=Q('#state');if(!node)return
 const has=dirty(key())
 node.textContent=has?'有未保存的修改':'已同步'
 node.classList.toggle('pending',has)
 Q('[data-a="save"]').disabled=Q('[data-a="discard"]').disabled=!has||busy
}
function refresh(stay=false){
 const [title,english,path]=list[cur]
 Q('h1').textContent=title;Q('#overline').textContent=String(Object.keys(list).indexOf(cur)+1).padStart(2,'0')+'　/　'+english.toUpperCase()
 Q('#where').textContent='管理中心　/　'+title
 Q('#visit').href=path||'/';Q('#visit').textContent=({links:'查看书签',album:'查看相册',account:'个人中心'})[cur]||'查看首页';Q('#visit').textContent+=' ↗'
 A('nav a').forEach(a=>a.dataset.page===cur?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'))
 const k=key()
 Q('#actions').innerHTML=endpoints[k]?`<span id="state"></span>`+btn('discard','还原','secondary')+btn('save',ic('save')+({home:'保存首页',theme:'保存壁纸',links:'保存书签'})[k],'primary'):cur==='music'?btn('tune',ic('add')+'添加音乐','primary'):cur==='album'?btn('upload',ic('add')+'上传照片','primary'):cur==='users'?btn('reloadUsers','刷新列表','secondary'):''
 ;({home,film,music,theme,links,album:library,users,account})[cur]()
 bindSort();status();if(!stay)scrollTo(0,0)
}
function route(){
 const hash=location.hash.slice(1)
 cur=Object.hasOwn(list,hash)?hash:'home';drawer(false);refresh()
}
function drawer(on){document.body.classList.toggle('drawer',on);Q('#menu').setAttribute('aria-expanded',String(on))}
async function store(){
 const k=key(),value=structuredClone(draft[k])
 if(k==='home'){
  if(cur==='home'&&!Q('#homeForm').reportValidity())return

 }
 if(k==='theme'){
  if(value.day.some(i=>value.night.includes(i)))throw Error('同一张壁纸不能同时分配给日间和夜间')
  if(!value.day.length&&!value.night.length)throw Error('至少保留一张日间或夜间壁纸')
  const latest=await api('theme');if(JSON.stringify(latest)!==JSON.stringify(saved.theme))throw Error('壁纸已在其他地方修改，请先还原并重新加载')
 }
 if(k==='links'&&value.groups.some(g=>!g.items.length))throw Error('空分组无法展示，请添加站点或移除空分组')
 const result=await api(endpoints[k],'PUT',value)
 if(JSON.stringify(draft[k])===JSON.stringify(value))set(k,result)
 else{saved[k]=structuredClone(result);if(result.rev)draft[k].rev=result.rev}
 refresh(true);notify('已保存，刷新前台即可查看')
}
const actions={
 save:async()=>{busy=true;status();try{await store()}finally{busy=false;status()}},
 discard:()=>{const k=key();confirmAction('还原为线上版本',k==='home'?'首页文案与滚动相册共用同一份草稿。还原后，两处未保存的修改都会丢失。':'本页未保存的修改将丢失。','还原',async()=>{set(k,await api(endpoints[k]));group=0;refresh(true)})}
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]');if(!el||busy)return
 const [name,...args]=el.dataset.a.split(':')
 try{await actions[name](...args)}catch(err){if(dlg.open)Q('#formError').textContent=err.message;else notify(err.message,true)}
})
addEventListener('beforeunload',e=>{if(changed()||busy){e.preventDefault();e.returnValue=''}})
function appearance(){
 Q('#tone').innerHTML=ic(document.body.classList.contains('dark')?'day':'night')
}
async function init(){
 user=await api('session')
 if(!user.authed){location.replace('/login/?next='+encodeURIComponent(location.pathname+location.hash));return}
 if(user.role!=='admin'){location.replace('/account/');return}
 const [h,t,l,photos,members]=await Promise.all([api('homepage'),api('theme'),api('links'),allImages(),api('users')])
 images=photos;set('home',h);set('theme',t);set('links',l);membersList=members.users
 Q('#who').textContent=user.username;Q('#initial').textContent=user.username[0].toUpperCase()
 Q('nav').innerHTML=Object.entries(list).map(([id,o])=>(tabgroup[id]?tip(tabgroup[id]):'')+`<a href="#${id}" data-page="${id}">${ic(id)}${o[0]}</a>`).join('')
 Q('#menu').innerHTML=ic('menu');Q('#menu').onclick=()=>drawer(!document.body.classList.contains('drawer'))
 Q('#shade').onclick=()=>drawer(false);Q('nav').onclick=()=>drawer(false)
 Q('#exit').innerHTML=ic('exit')
 Q('#exit').onclick=()=>confirmAction('退出管理中心',changed()?'未保存的修改会丢失，确定退出吗？':'确定退出当前账号吗？','退出',async()=>{await api('logout','POST');draft={};saved={};busy=false;location.replace('/')})
 Q('#tone').onclick=()=>{localStorage.setItem('studio-tone',document.body.classList.toggle('dark')?'dark':'light');appearance()};appearance()
 Q('#studio').hidden=false;Q('#loading').hidden=true
 window.onhashchange=route;route()
}
document.body.classList.toggle('dark',localStorage.getItem('studio-tone')==='dark')


function tabs(opts,current,action){
 return '<div class="tabs">'+Object.entries(opts).map(([k,v])=>btn(action+':'+k,esc(v),current===k?'active':'','aria-pressed="'+(current===k)+'"')).join('')+'</div>'
}
function home(){
 const h=draft.home
 const input=(k,t,l,type)=>field(k,t,h[k],l,type)
 view.innerHTML=`<div class="split"><form id="homeForm" class="stack" autocomplete="off">
 <div class="box stack"><h2>首屏与自我介绍</h2>
 ${input('eyebrow','标题上方的小字',28)}${input('quote','首屏短句 · 最多三行',54,'area')}
 <div class="sep row">${h.portrait?photo(h.portrait):'<img class="thumb" src="/favicon/siwu-plane.svg" alt="十五">'}<div class="push"><h3>站长头像</h3>${tip((find(h.portrait)?.name||'漫画头像')+' · 首页和关于页')}</div>${h.portrait?btn('restorePortrait','恢复漫画头像','secondary'):''}${btn('portrait','更换','secondary')}</div>
 ${input('bio','自我介绍 · 最多三行',100,'area')}</div>
 <div class="box stack"><h2>分区标题</h2><div class="duo">${input('journalTitle','文章',10)}${input('albumTitle','滚动相册',10)}${input('linksTitle','书签',10)}${input('contactTitle','明信片',10)}</div></div>
 <div class="box stack"><h2>联系信息</h2>${input('contact','明信片正文',48,'area')}${input('email','电子邮箱',100,'email')}${input('github','GitHub 主页',220,'url')}${input('bilibili','哔哩哔哩主页',220,'url')}</div>
 </form>
 <div class="stack stick"><div class="box stack"><div class="between"><h2>首屏预览</h2>${tabs({day:'日间',night:'夜间'},mode,'preview')}</div><div id="heroPreview"></div>
 <div class="between">${tip('预览使用所选时段的第一张壁纸')}<a href="#theme">管理壁纸 ↗</a></div></div>
 <div class="box stack"><div class="between"><h2 id="albumTitle"></h2><a href="#film">编排相册 ↗</a></div><div class="photoLine">${h.gallery.map(i=>photo(i,'')).join('')}</div></div>
 <div class="box"><div class="between"><h2 id="linksTitle"></h2><a href="#links">管理书签 ↗</a></div>${tip(saved.links.groups.map(g=>g.name).join('　·　'))}</div></div></div>`
 preview()
 Q('#homeForm').onsubmit=e=>e.preventDefault()
 Q('#homeForm').oninput=e=>{
  const el=e.target;h[el.name]=el.value
  el.setCustomValidity(el.value.split('\n').length>3?'最多三行':'')
  preview();status()
 }
}
function preview(){
 const h=draft.home,t=draft.theme,id=t[mode].find(i=>!t[mode==='day'?'night':'day'].includes(i))
 const el=Q('#heroPreview')
 if(!el)return
 if(!el.firstChild)el.innerHTML=`<div class="miniHero ${mode}">${photo(id,'','small')}<i>SIWU</i><strong></strong><b>十五<em>Siwu</em></b><p></p></div>`
 Q('strong',el).textContent=h.eyebrow;Q('p',el).textContent=h.quote;Q('#albumTitle').textContent=h.albumTitle;Q('#linksTitle').textContent=h.linksTitle
}
function arrows(i,count,action){
 return mini(action+':'+i+':-1','up','上移',i===0)+mini(action+':'+i+':1','down','下移',i===count-1)
}
function move(arr,i,delta){
 const from=Number(i),to=from+Number(delta)
 if(to>=0&&to<arr.length)arr.splice(to,0,...arr.splice(from,1))
}
function film(){
 const ids=draft.home.gallery
 view.innerHTML=`<div class="split"><div class="box stack">
 <div class="between"><h2>首页照片　${tag(ids.length+' / 5')}</h2>${btn('choose:append',ic('add')+'添加照片','secondary',ids.length>=5?'disabled':'')}</div>
 ${tip('从左到右按编号展示。调整仅影响首页，不会删除相册原图。')}
 <div>${ids.map((id,i)=>`<div class="listItem"><i class="num">0${i+1}</i>${photo(id)}<div class="info"><strong>${esc(find(id)?.name)}</strong>${tip(find(id)?.album)}</div><div class="ops">${arrows(i,ids.length,'filmMove')}${btn('choose:'+i,'替换','secondary')}${mini('unfilm:'+i,'del','移出首页',ids.length===1)}</div></div>`).join('')||empty('从素材库中选择照片')}</div></div>
 <div class="box stack stick"><div class="between"><h2>展示顺序</h2><a href="#album">相册素材 ↗</a></div><div class="photoLine">${ids.map(id=>photo(id,'')).join('')}</div>${tip('首页内容和滚动相册一起保存。')}</div></div>`
}
function roles(id,h=draft.home,t=draft.theme){
 return [h.gallery.includes(id)&&'首页 '+(h.gallery.indexOf(id)+1),t.day.includes(id)&&'日间',t.night.includes(id)&&'夜间',h.portrait===id&&'站长头像'].filter(Boolean)
}
function tile(item,action,active='',badge=''){
 return btn(action+':'+item.id,photo(item.id,'')+`<b>${esc(item.name)}</b><small>${esc(item.album)}　${item.width} × ${item.height}</small>`+(badge?`<span class="badge">${esc(badge)}</span>`:''),'tile '+(active?'picked':''),active?'aria-pressed="true"':'')
}
let picker,filterText=''
function selectPicture(slot){
 picker=slot;filterText=''
 pop(slot==='portrait'?'选择站长头像':'选择首页照片',`<div class="stack"><input id="pickFilter" type="search" placeholder="搜索照片名称或相册"><div class="grid" id="choice"></div></div>`,'',null,'wide')
 Q('#pickFilter').oninput=e=>{filterText=e.target.value;showPics()}
 showPics()
}
function match(p,text){return (p.album+' '+p.name).toLowerCase().includes(text.toLowerCase().trim())}
function showPics(){
 Q('#choice').innerHTML=images.filter(p=>match(p,filterText)).map(p=>tile(p,'pick','',roles(p.id).join(' · '))).join('')||empty('没有匹配的照片')
}
function assignWallpaper(id,period){
 const t=draft.theme,ids=t[period],other=t[period==='day'?'night':'day']
 if(ids.includes(id))return true
 if(ids.length>=30)throw Error('每个时段最多 30 张')
 if(other.includes(id)){
  const to=period==='day'?'日间':'夜间'
  if(!confirm('这张壁纸已属于另一时段。要将它移到'+to+'组吗？'))return false
  other.splice(other.indexOf(id),1)
 }
 ids.push(id)
 return true
}
function theme(){
 const t=draft.theme,ids=t[period]
 view.innerHTML=`<div class="stack"><div class="box stack"><div class="between">${tabs({day:'日间　'+t.day.length,night:'夜间　'+t.night.length},period,'period')}${tag(ids.length+' / 30')}</div>
 <div>${tip('日间 06:00 至 18:00，其余时间为夜间。首页从对应时段随机展示，内页优先用第一张。空组使用默认底色，不会混用。当前组至少有两张时可随机切换。')}</div>
 <div class="wallstrip">${ids.map((id,i)=>`<div>${photo(id,'')}<div class="ops">${i?btn('prior:'+id,'设为首张'):tag('首张')}${mini('toggle:'+id,'del','移出壁纸组')}</div></div>`).join('')||empty('此时段还没有专属壁纸')}</div></div>
 <div class="between"><h2>选择壁纸</h2>${tip('点击图片加入或移出当前时段')}</div>
 <div class="grid">${images.map(p=>tile(p,'toggle',ids.includes(p.id),[t.day.includes(p.id)&&'日间',t.night.includes(p.id)&&'夜间'].filter(Boolean).join(' · '))).join('')||empty('请先上传照片')}</div></div>`
}
Object.assign(actions,{
 preview:k=>{mode=k;refresh(true)},restorePortrait:()=>{draft.home.portrait='';refresh(true)},portrait:()=>selectPicture('portrait'),choose:selectPicture,
 pick:id=>{
   const h=draft.home
   if(picker==='portrait')h.portrait=id
   else if(h.gallery.includes(id)&&h.gallery[picker]!==id)throw Error('这张图已经在首页中，可以直接调整顺序')
   else if(picker==='append')h.gallery.push(id)
   else h.gallery[picker]=id
   dlg.close();refresh(true)
 },
 filmMove:(i,d)=>{move(draft.home.gallery,i,d);refresh(true)},unfilm:i=>{draft.home.gallery.splice(i,1);refresh(true)},
 period:k=>{period=k;refresh(true)},
 toggle:id=>{const ids=draft.theme[period],i=ids.indexOf(id);if(i>=0)ids.splice(i,1);else assignWallpaper(id,period);refresh(true)},
 prior:id=>{const ids=draft.theme[period];ids.unshift(...ids.splice(ids.indexOf(id),1));refresh(true)}
})


const groups=()=>draft.links.groups
function links(){
 const gs=groups();group=Math.max(0,Math.min(group,gs.length-1))
 const g=gs[group]
 if(!g){
  view.innerHTML=`<div class="box stack">${empty('还没有书签。先创建分组，再添加站点。')}${btn('editGroup:new','＋ 新建分组','primary')}</div>`
  return
 }
 view.innerHTML=`<div class="groupLayout">
 <div class="box groupMenu stick">${gs.map((g,i)=>btn('group:'+i,esc(g.name)+tip(g.items.length),i===group&&!linkSearch?'on':'')).join('')}${btn('editGroup:new','＋ 新建分组','danger')}</div>
 <div class="stack"><div class="toolbar"><input type="search" id="lookup" placeholder="在所有分组中搜索站点、域名或描述" value="${esc(linkSearch)}">${btn('editLink:'+group+':new',ic('add')+' 添加站点','primary')}</div>
 <div class="box stack"><div id="groupInfo" ${linkSearch?'hidden':''}><div class="between"><div><h2>${esc(g.name)}　${tag(g.items.length+' 个站点')}</h2></div><div class="ops">${arrows(group,gs.length,'moveGroup')}${btn('editGroup:'+group,'编辑分组','secondary')}${mini('removeGroup:'+group,'del','删除分组')}</div></div></div>
 <div id="linkItems"></div></div>
 ${tip('首页和书签页共用这份列表。第一个分组默认在首页展开，保存后两处同时更新。')}</div></div>`
 Q('#lookup').oninput=e=>{linkSearch=e.target.value;paintLinks();bindSort()}
 Q('.groupMenu .on')?.scrollIntoView({block:'nearest',inline:'nearest'})
 paintLinks()
}
function paintLinks(){
 const txt=linkSearch.trim().toLowerCase()
 Q('#groupInfo').hidden=!!txt
 Q('#linkItems').innerHTML=groups().map((g,n)=>!txt&&n!==group?'':g.items.map((item,i)=>{
   if(txt&&![g.name,item.title,item.url,item.desc].join(' ').toLowerCase().includes(txt))return ''
   const pair=n+':'+i
   const url=new URL(item.url,location.origin)
   const href=['https:','http:'].includes(url.protocol)?url.href:'#'
   return `<div class="listItem"><div class="siteIcon">${esc(item.title[0])}</div>
    <div class="info"><strong><a target="_blank" rel="noopener noreferrer" href="${esc(href)}">${esc(item.title)} ↗</a></strong>
    <span>${esc(item.desc)}</span>${tip((txt?g.name+'　/　':'')+url.hostname)}</div>
    <div class="ops">${txt?'':arrows(i,g.items.length,'linkMove:'+n)}${btn('editLink:'+pair,'编辑 · 移动','secondary')}${mini('removeLink:'+pair,'del','删除站点')}</div></div>`
 }).join('')).join('')||empty(txt?'没有找到相关站点':'这个分组是空的，请添加站点')
}
Object.assign(actions,{
 group:i=>{group=+i;linkSearch='';refresh(true)},
 editGroup:i=>{
  const fresh=i==='new',gs=groups()
  if(fresh&&gs.length>=40)throw Error('最多 40 个分组')
  pop(fresh?'新建分组':'编辑分组',field('name','分组名称',gs[i]?.name,40),fresh?'创建分组':'应用修改',({name})=>{
   if(!name||gs.some((a,n)=>n!==+i&&a.name===name))throw Error('请填写没有重复的名称')
   if(fresh){gs.push({name,desc:'',items:[]});group=gs.length-1}
   else gs[i].name=name
   linkSearch='';refresh(true)
  })
 },
 removeGroup:i=>{
  const g=groups()[i]
  confirmAction('删除分组「'+g.name+'」','将从列表移除该组和其中的 '+g.items.length+' 个站点。保存前可以还原。','删除分组',()=>{groups().splice(i,1);refresh(true)})
 },
 moveGroup:(i,d)=>{move(groups(),i,d);group=+i+(+d);refresh(true)},
 linkMove:(g,i,d)=>{move(groups()[g].items,i,d);refresh(true)},
 removeLink:(g,i)=>confirmAction('删除站点','移除「'+groups()[g].items[i].title+'」？保存前可以还原。','移除',()=>{groups()[g].items.splice(i,1);refresh(true)}),
 editLink:(g,i)=>{
  const gs=groups(),fresh=i==='new',item=gs[g].items[i]||{}
  pop(fresh?'添加站点':'编辑站点',`<div class="stack">${field('title','站点名称',item.title,60)}${field('url','完整网址',item.url,300,'url','required placeholder="https://"')}
  <label class="field">所属分组<select name="dest">${gs.map((a,n)=>`<option value="${n}" ${+g===n?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label>
  ${field('desc','卡片描述',item.desc,120,'area','')}<div id="cardDemo" class="box"></div></div>`,fresh?'加入分组':'应用修改',({title,url,desc,dest})=>{
    if(!title)throw Error('请填写站点名称')
    const u=new URL(url)
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('请输入 HTTP 或 HTTPS 网站地址')
    if(gs.some(o=>o.items.some(v=>v!==item&&new URL(v.url,location.origin).href===u.href)))throw Error('站点地址已经存在')
    if((fresh||dest!==g)&&gs[dest].items.length>=120)throw Error('目标分组已满')
    const next={title,url,desc}
    if(!fresh&&dest===g)gs[g].items[i]=next
    else{if(!fresh)gs[g].items.splice(i,1);gs[dest].items.push(next)}
    group=+dest;linkSearch='';refresh(true)
  })
  const update=()=>{
   const data=new FormData(Q('#editor'));let host='网址'
   try{host=new URL(data.get('url')).hostname||host}catch{}
   Q('#cardDemo').innerHTML=tip(host)+`<h2>${esc(data.get('title')||'站点名称')} ↗</h2><p>${esc(data.get('desc'))}</p>`
  }
  Q('#formBody .stack').oninput=update;update()
 }
})


let dragged
function bindSort(){
 const enable=(el,kind,n)=>{
   el.draggable=true;el.dataset.order=kind+':'+n
   el.title=kind==='link'?'拖动排序，或拖到其他分组':'拖动调整顺序'
   for(const child of el.querySelectorAll('a,img'))child.draggable=false
 }
 if(cur==='film')A('.listItem',view).forEach((el,i)=>enable(el,'film',i))
 if(cur==='links'){
   A('.groupMenu [data-a^="group:"]').forEach((el,i)=>enable(el,'group',i))
   if(!linkSearch)A('#linkItems .listItem',view).forEach((el,i)=>enable(el,'link',i))
 }
}
view.addEventListener('dragstart',e=>{
 const row=e.target.closest('[data-order]')
 if(!row||busy||e.target.closest('input,textarea'))return
 dragged=row.dataset.order.split(':');e.dataTransfer.setData('text/plain',row.innerText);e.dataTransfer.effectAllowed='move'
 row.classList.add('moving')
})
function targetOf(e){
 const el=e.target.closest('[data-order]')
 if(!el||!dragged)return
 const [kind,n]=el.dataset.order.split(':')
 if(kind===dragged[0]&&dragged[1]!==n||kind==='group'&&dragged[0]==='link'&&+n!==group)return el
}
view.addEventListener('dragover',e=>{
 const row=targetOf(e)
 A('.overRow',view).forEach(el=>el.classList.remove('overRow'))
 if(!row)return
 e.preventDefault();row.classList.add('overRow')
})
view.addEventListener('drop',e=>{
 const row=targetOf(e);if(!row)return
 e.preventDefault()
 const [kind,n]=row.dataset.order.split(':'),[from,index]=dragged
 if(kind===from){
   const arr=kind==='film'?draft.home.gallery:kind==='group'?groups():groups()[group].items
   const current=groups()[group]
   move(arr,index,+n-index)
   if(kind==='group')group=groups().indexOf(current)
 }else{
   if(groups()[n].items.length>=120){notify('目标分组已满',true);return}
   groups()[n].items.push(...groups()[group].items.splice(+index,1))
   notify('已移至「'+groups()[n].name+'」，保存后生效')
 }
 dragged=null;refresh(true)
})
view.addEventListener('dragend',()=>{dragged=null;A('.moving,.overRow',view).forEach(el=>el.classList.remove('moving','overRow'))})


paths.music='M9 17V5L21 3V15M9 9L21 7M9 17A3.5 3 0 1 1 2 17A3.5 3 0 1 1 9 17M21 15A3.5 3 0 1 1 14 15A3.5 3 0 1 1 21 15'
let records=null,musicAttempt=0
const trackUrl=(t,art=false)=>'/api/siwu/music/'+t.id+(art?'/cover?v='+t.art:'/audio')
async function music(){
 if(!records){
  view.innerHTML=empty('正在读取歌单…')
  const seq=++musicAttempt
  try{const x=await api('music/library');if(seq!==musicAttempt||cur!=='music')return;records=x}
  catch(e){if(cur==='music')view.innerHTML=empty(e.message)+btn('reloadMusic','重新加载','secondary');return}
 }
 const songs=records.tracks,n=songs.filter(t=>t.live).length
 view.innerHTML=`<div class="box stack musicDesk"><div class="between"><h2>首页唱片机　${tag(n+" 首已上架")}</h2>`+btn('reloadMusic','刷新','secondary')+`</div>
 <small>上架后按列表顺序播放。没有上架曲目时，首页隐藏唱片机。修改立即保存。</small>
 <div>`+(songs.map((t,i)=>`<div class="listItem record"><div class="musicArt">${t.art?`<img alt="" src="${trackUrl(t,true)}">`:ic("music")}</div>
 <div class="info"><strong>${esc(t.title)}</strong><small>${esc(t.artist)} ${t.live?"· 已上架":"· 仅自己可见"}</small></div>
 <div class="ops">`+btn('listen:'+i,'试听','secondary')+btn('track:toggle:'+i,t.live?'下架':'上架',t.live?'secondary':'primary')+mini('tune:'+i,'edit','编辑曲目')+mini('track:up:'+i,'up','上移',i===0)+mini('track:down:'+i,'down','下移',i===songs.length-1)+mini('dropTrack:'+i,'del','删除曲目')+`</div></div>`).join('')||empty('还没有音乐，点击「添加音乐」上传第一首。'))+'</div></div>'
}
async function updateTracks(action,i,fields={}){
 const data=new FormData()
 data.set('action',action);data.set('rev',records.rev)
 if(i!=null)data.set('id',records.tracks[i].id)
 for(const [k,v] of Object.entries(fields))if(v!==undefined)data.set(k,v)
 const res=await fetch('/api/siwu/music/library',{method:'POST',body:data,headers:{'X-Siwu-Music':'1'}})
 const result=await res.json().catch(()=>({}))
 if(!res.ok)throw Error(result.error||(res.status===413?'文件太大，请压缩后上传':'保存未完成，请重试'))
 records=result
 if(cur==='music')music()
 notify('歌单已更新')
}
function releaseAudio(){
 const audio=Q('#previewTrack')
 if(!audio)return
 audio.pause()
 if(audio.src.startsWith('blob:'))URL.revokeObjectURL(audio.src)
 audio.removeAttribute('src');audio.load()
}
dlg.addEventListener('close',releaseAudio)
Object.assign(actions,{
 reloadMusic(){records=null;music()},
 listen(i){
  const t=records.tracks[i]
  pop(t.title,`<audio id="previewTrack" style="width:100%" controls preload="metadata" src="${trackUrl(t)}"></audio>`)
  Q('#previewTrack').play().catch(()=>notify('当前浏览器无法播放该音频',true))
 },
 async track(action,i){
  busy=true
  try{await updateTracks(action,i)}finally{busy=false}
 },
 dropTrack(i){confirmAction('删除曲目','将删除《'+records.tracks[i].title+'》的音频和封面。暂时不播放可以选择下架。','确认删除',()=>updateTracks('remove',i))},
 tune(i){
  if(!records)return notify('请先加载歌单',true)
  const t=records.tracks[i],upload=!t
  const pick=upload?`<label class="field">音频 · 最大 40 MB<input type="file" id="trackFile" required accept=".mp3,.flac,.m4a,.wav,.ogg"></label><audio id="previewTrack" style="width:100%" hidden controls preload="metadata"></audio>`:''
  const html=pick+field('title','曲名',t?.title,88)+field('artist','歌手 / 艺术家（选填）',t?.artist,80,'text','')+
  `<label class="field">封面（选填，最大 5 MB）<input id="trackArt" type="file" accept="image/jpeg,image/png,image/webp"></label>`+
  (t?.art?'<label class="musicTick"><input type="checkbox" id="clearArt">移除已有封面</label>':'')+
  `<label class="musicTick"><input type="checkbox" id="trackLive" ${t?.live?"checked":""}>在首页公开播放</label><small>仅上架可公开播放的音乐。未勾选时只有管理员可以试听。</small>`
  pop(upload?'添加音乐':'编辑曲目',html,upload?'上传并保存':'保存修改',async o=>{
   const audio=Q('#trackFile')?.files[0],image=Q('#trackArt').files[0]
   if(upload&&(!audio||audio.size>40*1024*1024))throw Error('请选择 40 MB 以内的音频')
   if(upload&&Q('#previewTrack').error)throw Error('音频无法播放，请检查格式')
   if(image?.size>5*1024*1024)throw Error('请选择 5 MB 以内的封面')
   Q('#submit').textContent=upload?'上传中…':'保存中…'
   try{await updateTracks(upload?'add':'edit',i,{title:o.title,artist:o.artist,audio,image,live:Q('#trackLive').checked?'1':'0',clear:Q('#clearArt')?.checked?'1':'0'})}
   finally{Q('#submit').textContent=upload?'上传并保存':'保存修改'}
  })
  if(upload)Q('#trackFile').onchange=e=>{
   const f=e.target.files[0],a=Q('#previewTrack')
   releaseAudio();a.hidden=true
   if(!f)return
   if(f.size>40*1024*1024){Q('#formError').textContent='音频超过 40 MB';return}
   Q('#formError').textContent=''
   Q('#formBody input[name=title]').value=f.name.replace(/\.[^.]+$/,'').slice(0,88)
   a.hidden=false;a.src=URL.createObjectURL(f)
  }
 }
})


function library(){
 const albums=[...new Set(images.map(p=>p.album))]
 if(!albums.includes(album))album=''
 view.innerHTML=`<div class="stack"><div class="toolbar"><input type="search" id="imageFilter" placeholder="按照片或相册名称搜索" value="${esc(query)}"><select id="albums" aria-label="选择相册"><option value="">所有相册</option>${albums.map(a=>`<option ${a===album?'selected':''}>${esc(a)}</option>`).join('')}</select>
 <select id="usage" aria-label="筛选用途">${Object.entries({all:'全部用途',using:'正在使用',free:'未选用'}).map(([id,t])=>`<option value="${id}" ${id===scope?'selected':''}>${t}</option>`).join('')}</select></div>
 <div class="between">${tip('选中照片可查看原图、管理展示位置或删除素材。上传和删除会直接更新公开相册。')}<span id="pictureCount" class="tag"></span></div>
 <div id="tiles" class="grid"></div></div>`
 Q('#imageFilter').oninput=e=>{query=e.target.value;paintLibrary()}
 Q('#albums').onchange=e=>{album=e.target.value;paintLibrary()}
 Q('#usage').onchange=e=>{scope=e.target.value;paintLibrary()}
 paintLibrary()
}
function paintLibrary(){
 const subset=images.filter(p=>(!album||p.album===album)&&match(p,query)&&(scope==='all'||(roles(p.id).length>0||fixedArt.has(p.id))===(scope==='using')))
 Q('#pictureCount').textContent=subset.length+' / '+images.length
 Q('#tiles').innerHTML=subset.map(p=>tile(p,'detail','',[...roles(p.id),...(fixedArt.has(p.id)?['文章封面']:[])].join(' · '))).join('')||empty('没有匹配的照片')
}
const fixedArt=new Set()
function detail(id){
 const p=find(id),assigned=roles(id,saved.home,saved.theme),pending=roles(id)
 const protectedImage=fixedArt.has(id)||assigned.length||pending.length
 pop(p.name,`<div class="stack">${photo(id,'poster','small')}<div class="between">${tip(p.album+'　/　'+p.width+' × '+p.height)}<a target="_blank" href="${src(id,'original')}">查看原图 ↗</a></div>
 <div>${tip('线上用途　'+[...assigned,...(fixedArt.has(id)?['文章封面']:[])].join(' · ').replace(/^$/,'未选用'))}</div>
 <div class="toolbar">${btn('apply:portrait:'+id,'用作站长头像','secondary')}${btn('apply:film:'+id,'加入滚动相册','secondary')}${btn('apply:day:'+id,'加入日间','secondary')}${btn('apply:night:'+id,'加入夜间','secondary')}</div>
 ${tip('选择用途后会打开对应设置，保存后生效。')}
 <div class="sep between">${protectedImage?tip('使用中的素材受到保护。'):tip('删除将同时移除公开原图。')}${btn('deleteImage:'+id,'删除照片','danger',protectedImage?'disabled':'')}</div></div>`,'',null)
}
let files=[]
function uploader(){
 files=[]
 pop('上传到公开相册',`<div class="stack"><label class="field">选择或新建相册<input name="album" value="${esc(album||images[0]?.album||'未分组')}" maxlength="40" list="folders" required></label>
 <datalist id="folders">${[...new Set(images.map(a=>a.album))].map(a=>`<option value="${esc(a)}"></option>`).join('')}</datalist>
 <input id="files" type="file" accept="image/*" multiple hidden><button type="button" class="drop">拖入图片或点击选图</button>
 <div id="queue"></div>${tip('可以一次上传多张，成功后会立即出现在公开相册。')}</div>`,'开始上传',async data=>{
  if(!files.length)throw Error('请先选图')
  if(!/^[\p{L}\p{N}_-]{1,40}$/u.test(data.album))throw Error('相册名支持文字、数字、下划线和短横线')
  const total=files.length
  try{
   while(files.length){
    const f=files[0]
    Q('#submit').textContent='正在上传 '+(total-files.length+1)+' / '+total
    const rec=await api('images?'+new URLSearchParams({name:f.name,album:data.album}),'POST',f)
    images.unshift(rec);files.shift();queue()
   }
   notify('已上传 '+total+' 张照片')
  }finally{Q('#submit').textContent='继续上传';query='';album=data.album;scope='all';library()}
 })
 const drop=Q('.drop')
 function queue(){Q('#queue').textContent=files.map(f=>f.name).join('、')}
 function add(list){if(busy)return;files.push(...Array.from(list).filter(f=>f.type.startsWith('image/')));queue()}
 drop.onclick=()=>Q('#files').click()
 Q('#files').onchange=e=>add(e.target.files)
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
 drop.ondragleave=()=>drop.classList.remove('over')
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');add(e.dataTransfer.files)}
}
Object.assign(actions,{
 upload:uploader,detail,
 apply:(place,id)=>{
  let dest=place
  if(place==='portrait'){draft.home.portrait=id;dest='home'}
  else if(place==='film'){
   const ids=draft.home.gallery
   if(!ids.includes(id)&&ids.length>=5){
     pop('替换哪张照片？',`<div class="stack">${ids.map((x,i)=>btn('swap:'+i+':'+id,photo(x)+'　0'+(i+1)+' '+esc(find(x)?.name),'secondary swap')).join('')}</div>`,'',null);return
   }
   if(!ids.includes(id))ids.push(id)
  }else{
   period=place;dest='theme'
   const ids=draft.theme[place]
   if(!ids.includes(id)&&ids.length>=30)throw Error('当前时段已有 30 张，请先移除一张')
   if(!assignWallpaper(id,place))return
  }
  dlg.close();location.hash=dest
 },
 swap:(i,id)=>{draft.home.gallery[i]=id;dlg.close();location.hash='film'},
 deleteImage:id=>confirmAction('永久删除照片？','将删除「'+find(id).name+'」的原图和缩略图。此操作无法撤销。','确认删除',async()=>{
   await api('images/'+id,'DELETE');images=images.filter(p=>p.id!==id);library();notify('照片已删除')
 })
})
let membersList=[]
function users(){
 view.innerHTML=`<div class="box stack"><div class="between"><h2>全部账号　${tag(membersList.length+' 位')}</h2><input type="search" style="max-width:320px" id="memberFind" placeholder="搜索用户名或昵称"></div><div id="people"></div></div>`
 Q('#memberFind').oninput=e=>paintUsers(e.target.value.trim().toLowerCase())
 paintUsers('')
}
function paintUsers(q){
 Q('#people').innerHTML=membersList.filter(m=>(m.user+' '+m.nick).toLowerCase().includes(q)).map(m=>`<div class="listItem"><div class="siteIcon">${esc(m.user[0].toUpperCase())}</div>
 <div class="info"><strong>${esc(m.nick||m.user)}</strong>${tip('@'+m.user+'　·　'+String(m.createdAt||'').slice(0,10))}</div>${tag(m.role==='admin'?'管理员':'用户')}${m.user===user.username?tag('当前账号'):btn('removeUser:'+m.id,'删除账号','danger')}</div>`).join('')||empty('没有匹配的账号')
}
Object.assign(actions,{
 reloadUsers:async()=>{membersList=(await api('users')).users;users()},
 removeUser:id=>{
  const m=membersList.find(a=>a.id===id)
  pop('删除账号',`<div class="stack">${tip('此操作不可撤销。请填写用户名 '+m.user+' 以确认删除。')}${field('confirm','用户名')}</div>`,'永久删除',async v=>{
   if(v.confirm!==m.user)throw Error('用户名不一致')
   await api('users/'+id,'DELETE');membersList=membersList.filter(a=>a.id!==id);users();notify('账号已删除')
  },'danger')
 }
})
function account(){
 view.innerHTML=`<form class="box stack" id="accountForm" style="max-width:650px"><h2>登录信息</h2>
 ${field('username','登录账号',user.username,24,'text','required autocomplete="username" minlength="3"')}
 ${field('currentPassword','当前密码','',256,'password','required autocomplete="current-password"')}
 ${field('newPassword','新密码 · 不修改请留空','',256,'password','minlength="8" autocomplete="new-password"')}
 ${field('repeatPassword','再次输入新密码','',256,'password','autocomplete="new-password"')}
 ${tip('密码至少 8 位。修改后，其他设备需要重新登录。')}<div class="row"><button class="primary" type="submit">保存登录信息</button></div></form>`
 Q('#accountForm').onsubmit=async e=>{
  e.preventDefault()
  const form=e.target,data=Object.fromEntries(new FormData(form))
  if(data.newPassword!==data.repeatPassword)return notify('两次输入的新密码不一致',true)
  if(data.username===user.username&&!data.newPassword)return notify('没有需要保存的修改')
  delete data.repeatPassword
  const button=Q('button',form);button.disabled=true
  try{
   const res=await api('account','POST',data)
   membersList.find(a=>a.user===user.username).user=res.username
   Q('#who').textContent=user.username=res.username;Q('#initial').textContent=user.username[0].toUpperCase()
   if(cur==='account')account()
   notify('登录信息已更新')
  }catch(err){notify(err.message,true)}finally{button.disabled=false}
 }
}
init().catch(err=>{Q('#loading').hidden=false;Q('#loading').innerHTML=esc(err.message)+'　<a href="/admin/">重试</a>';Q('#studio').hidden=true})
