(()=>{
const face=document.querySelector('#opening .artwork'),zoom=document.getElementById('artZoom')
if(!face||!zoom)return
face.addEventListener('click',()=>{
 zoom.querySelector('img').src=face.querySelector('img').src
 zoom.showModal()
})
zoom.addEventListener('close',()=>face.focus({preventScroll:true}))
const media=matchMedia('(prefers-reduced-motion:no-preference) and (pointer:fine)')
let raf=0
const hero=document.getElementById('opening')
hero.addEventListener('pointermove',ev=>{
 if(!media.matches)return
 cancelAnimationFrame(raf)
 raf=requestAnimationFrame(()=>{
  const rect=hero.getBoundingClientRect()
  hero.style.setProperty('--px',((ev.clientX-rect.left)/rect.width-.5)*12+'px')
  hero.style.setProperty('--py',((ev.clientY-rect.top)/rect.height-.5)*10+'px')
 })
})
hero.addEventListener('pointerleave',()=>{
 cancelAnimationFrame(raf);hero.style.setProperty('--px','0px');hero.style.setProperty('--py','0px')
})
})()
