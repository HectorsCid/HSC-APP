/* Six stable positions. The gesture only proposes an order; persistence is owned by the report. */
(function(root){
  function moved(layout,from,to){
    const result=layout.slice(),item=result[from];if(item==null||to<0||to>=result.length)return result;
    if(result[to]==null){result[from]=null;result[to]=item}
    else{result.splice(from,1);result.splice(to,0,item)}
    return result;
  }
  function attach(grid,api){
    const doc=grid.ownerDocument;
    let g=null,ignore=0;
    const tile=t=>t?.closest?.('[data-photo-tile]');
    const at=(x,y)=>tile(doc.elementFromPoint(x,y));
    function clean(){if(!g)return;clearTimeout(g.timer);grid.querySelectorAll('.ev-held,.ev-drop').forEach(e=>e.classList.remove('ev-held','ev-drop'));g=null}
    function start(target,x,y){
      clean();const t=tile(target);if(!t?.dataset.occupied||target.closest('[data-ev-retry]')||api.busy())return;
      const state=g={x,y,from:Number(t.dataset.photoTile),layout:api.layout(),held:false};
      state.timer=setTimeout(()=>{if(!t.isConnected||api.busy()){clean();return}state.held=true;t.classList.add('ev-held');navigator.vibrate?.(20)},420);
    }
    function move(e,x,y){
      if(!g)return;if(!g.held){if(Math.hypot(g.x-x,g.y-y)>8)clean();return}
      if(e.cancelable)e.preventDefault();grid.querySelector('.ev-drop')?.classList.remove('ev-drop');const t=at(x,y);if(t&&grid.contains(t))t.classList.add('ev-drop');
    }
    function end(e,x,y){if(!g)return;const state=g;clean();if(!state.held)return;
      ignore=Date.now()+550;if(e.cancelable)e.preventDefault();const t=at(x,y);
      if(t&&grid.contains(t)&&Number(t.dataset.photoTile)!==state.from)api.move(state.from,Number(t.dataset.photoTile),state.layout);
    }
    grid.addEventListener('touchstart',e=>{if(e.touches.length===1)start(e.target,e.touches[0].clientX,e.touches[0].clientY);else clean()},{passive:true});
    grid.addEventListener('touchmove',e=>move(e,e.touches[0].clientX,e.touches[0].clientY),{passive:false});
    grid.addEventListener('touchend',e=>end(e,e.changedTouches[0].clientX,e.changedTouches[0].clientY),{passive:false});
    grid.addEventListener('touchcancel',clean);
    grid.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'&&e.button===0)start(e.target,e.clientX,e.clientY)});
    doc.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')move(e,e.clientX,e.clientY)});
    doc.addEventListener('pointerup',e=>{if(e.pointerType!=='touch')end(e,e.clientX,e.clientY)});
    doc.addEventListener('pointercancel',e=>{if(e.pointerType!=='touch')clean()});root.addEventListener('blur',clean);
    grid.addEventListener('dragstart',e=>e.preventDefault());
    grid.addEventListener('contextmenu',e=>{if(tile(e.target)?.dataset.occupied)e.preventDefault()});
    grid.addEventListener('click',e=>{if(Date.now()<ignore||api.busy())return;const t=tile(e.target);if(t)api.open(Number(t.dataset.photoTile),!!e.target.closest('[data-ev-retry]'))});
  }
  const lib={moved,attach};if(typeof module!=='undefined')module.exports=lib;else root.HscReportPhotos=lib;
})(typeof window!=='undefined'?window:globalThis);
