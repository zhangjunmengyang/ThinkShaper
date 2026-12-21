// In preview the parent owns hit testing for the whole gesture. Moving an
// iframe away from a latched wheel target can drop the rest of that gesture.
// Only the expanded page needs to signal Escape or a pinch back to the reader.
const readerBridge = `<script>
(() => {
  let browsing=false, scale=1, sum=0, last=0
  const exit=()=>parent.postMessage({type:'thinkshaper:exit'},'*')
  document.documentElement.setAttribute('data-thinkshaper-preview','')
  window.addEventListener('message',e=>{
    if(e.source!==parent || e.data?.type!=='thinkshaper:browse')return
    browsing=e.data.active===true
    document.documentElement.toggleAttribute('data-thinkshaper-preview',!browsing)
    scale=1;sum=0;last=0
  })
  window.addEventListener('keydown',e=>{
    if(browsing&&!e.defaultPrevented&&!e.isComposing&&e.key==='Escape')exit()
  })
  for(const type of ['gesturestart','gesturechange','gestureend']){
    window.addEventListener(type,e=>{
      if(!browsing)return
      e.preventDefault()
      if(type==='gesturestart')scale=e.scale||1
      if(e.scale>0&&e.scale/scale<.75)exit()
    },{capture:true,passive:false})
  }
  window.addEventListener('wheel',e=>{
    if(!browsing||!(e.ctrlKey||e.metaKey))return
    e.preventDefault()
    const now=performance.now()
    sum=Math.max(0,(now-last<200?sum:0)+e.deltaY*(e.deltaMode?16:1))
    last=now
    if(sum>24){exit();sum=0}
  },{capture:true,passive:false})
})()
document.currentScript.remove()
</script>`

export function previewDocument(html: string) {
  // Keep the doctype first so the preview remains in standards mode.
  return html.replace(/^(\s*<!doctype[^>]*>)?/i, (prefix) => prefix + readerBridge)
}
