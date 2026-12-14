// Safari can still zoom on repeated taps even with touch-action: manipulation.
// Suppress every subsequent tap in a rapid stationary sequence, not a pan or pinch.
(function installTouchGuard() {
  let start = null;
  let previous = null;
  const distance = (a,b) => Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  const isEditable = target => !!target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
  const reset = () => { start = null; previous = null; };
  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || isEditable(event.target)) { reset(); return; }
    const t = event.touches[0];
    start = {clientX:t.clientX,clientY:t.clientY,identifier:t.identifier,time:performance.now()};
  }, {passive:true,capture:true});
  document.addEventListener('touchmove', event => {
    if (!start || event.touches.length !== 1 || distance(event.touches[0],start)>12) reset();
  }, {passive:true,capture:true});
  document.addEventListener('touchcancel',reset,{passive:true,capture:true});
  document.addEventListener('touchend', event => {
    if (!start || event.touches.length || event.changedTouches.length !== 1 || isEditable(event.target)) { reset(); return; }
    const t=event.changedTouches[0], now=performance.now();
    if(t.identifier!==start.identifier||distance(t,start)>12||now-start.time>350){reset();return;}
    start=null;
    const tap={clientX:t.clientX,clientY:t.clientY,time:now};
    const repeated=previous && now-previous.time<=450 && distance(tap,previous)<=48;
    // Retain every tap, even cancelled ones, so a third or fourth tap cannot restart zoom.
    previous=tap;
    if(repeated && event.cancelable){
      event.preventDefault();
      // A cancelled touchend suppresses the native click on modern Safari.
      // Preserve rapid button presses (e.g. servings +/-) without enabling zoom.
      const button=event.target?.closest?.('button');
      if(button&&!button.disabled)button.click();
    }
  },{passive:false,capture:true});
  document.addEventListener('dblclick',event=>{
    if(!isEditable(event.target)&&event.cancelable)event.preventDefault();
  },{passive:false,capture:true});
})();
