(()=>{
 const documentBody=document.body
 const hero=document.getElementById('scene')
 const art=hero||document.getElementById('sky')
 const mode=document.getElementById('mode')||document.querySelector('.tone')
 const swap=document.getElementById(hero?'random':'shuffle')
 if(!art||!mode)return
 const account=mode.matches('.tone')
 const focus=hero&&document.getElementById('focus')
 let group='',sets={day:[],night:[]},active='',seq=0,loaded=false
 const pick=arr=>arr[Math.floor(Math.random()*arr.length)]
 function preference(){
   const stored=sessionStorage.getItem('siwu-tone')
   const hour=new Date().getHours()
   return stored?stored==='dark':hour<6||hour>=18
 }
 function controls(){
   if(!swap)return
   const choices=sets[group].length
   swap.hidden=choices<2
   swap.setAttribute('aria-label',group==='night'?'随机更换夜间壁纸':'随机更换日间壁纸')
   swap.title=swap.getAttribute('aria-label')
 }
 function empty(){
   if(focus){
     if(documentBody.classList.contains('focus'))focusMode(false)
     focus.hidden=true
     if(typeof enter==='function')enter()
   }
 }
 async function show(randomize=false){
   const ticket=++seq
   const pool=sets[group]
   controls()
   if(!pool.length){if(loaded)empty();return}
   const remaining=pool.filter(id=>id!==active)
   if(swap)swap.disabled=true
   while(remaining.length){
     const id=randomize||hero?pick(remaining):remaining[0]
     remaining.splice(remaining.indexOf(id),1)
     const src='/api/siwu/images/'+encodeURIComponent(id)+'?size=large'
     const next=new Image()
     next.src=src
     try{await next.decode()}catch{if(ticket!==seq)return;continue}
     if(ticket!==seq)return
     if(active&&hero&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
       const old=art.cloneNode()
       old.removeAttribute('id');old.className='previousWallpaper'
       Object.assign(old.style,{position:'fixed',inset:'0',width:'100%',height:'100%',objectFit:'cover',objectPosition:getComputedStyle(art).objectPosition,transform:art.style.transform,zIndex:-2,pointerEvents:'none'})
       art.after(old)
       old.animate([{clipPath:'polygon(0 0,130% 0,100% 100%,0 100%)'},{clipPath:'polygon(0 0,0 0,-30% 100%,0 100%)'}],{duration:720,easing:'cubic-bezier(.7,0,.2,1)'}).finished.then(()=>old.remove())
     }
     active=id
     
     art.src=src;art.style.visibility='visible'
     if(account)documentBody.style.setProperty('--art','url('+src+')')
     if(focus)focus.hidden=false
     break
   }
   if(!active)empty()
   if(swap)swap.disabled=false
 }
 function apply(dark,force=false){
   const next=dark?'night':'day'
   if(!force&&next===group)return
   group=next;active=''
   documentBody.classList.toggle('dark',dark)
   if(account)mode.textContent=dark?'浅色':'深色'
   mode.setAttribute('aria-label',dark?'切换到日间模式':'切换到夜间模式')
   mode.title=mode.getAttribute('aria-label')
   document.querySelectorAll('.previousWallpaper').forEach(img=>img.remove())
   art.style.visibility='hidden';art.removeAttribute('src')
   if(account)documentBody.style.removeProperty('--art')
   show()
 }
 mode.onclick=()=>{
   const dark=group!=='night'
   sessionStorage.setItem('siwu-tone',dark?'dark':'light');apply(dark)
 }
 if(swap)swap.onclick=()=>show(true)
 if(focus)focus.hidden=true
 apply(preference())
 fetch('/api/siwu/theme',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(t=>{
   const day=new Set(t.day),night=new Set(t.night)
   sets={day:[...day].filter(id=>!night.has(id)),night:[...night].filter(id=>!day.has(id))}
 }).catch(()=>{}).finally(()=>{loaded=true;apply(preference(),true)})
 const sync=()=>apply(preference())
 addEventListener('pageshow',sync)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
 setInterval(sync,30000)
})()
