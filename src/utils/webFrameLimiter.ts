/**
 * 브리프 애니메이션 HTML 을 약 30fps 로 진행시키는 스크립트.
 *
 * WebView 안에서 무언가 움직이면 대시보드 창 전체가 화면 주사율(90Hz)로 다시 그려진다.
 * 그래서 브라우저가 스스로 돌리는 CSS 애니메이션·전환과 SVG(SMIL) 애니메이션을 멈춰 두고,
 * 실제 흐른 시간만큼만 33ms 마다 앞으로 옮긴다 — 속도와 순서는 그대로다.
 */
export const FRAME_LIMITER_JS = `(function(){
  var STEP=33,q=[],id=0,owned=new WeakSet(),clocks=new WeakMap(),last=performance.now();
  window.requestAnimationFrame=function(f){q.push({id:++id,f:f});return id;};
  window.cancelAnimationFrame=function(i){q=q.filter(function(x){return x.id!==i;});};
  function stepCss(a,dt){
    if(a.playState==='finished'||a.playState==='idle')return;
    if(a.playState==='running'){a.pause();owned.add(a);}
    else if(!owned.has(a))return;
    var t=(a.currentTime||0)+dt*a.playbackRate;
    if(t>=a.effect.getComputedTiming().endTime)a.finish();else a.currentTime=t;
  }
  function stepSvg(s,dt){
    if(s.ownerSVGElement||!s.querySelector('animate,animateMotion,animateTransform,set'))return;
    if(!clocks.has(s)){s.pauseAnimations();clocks.set(s,s.getCurrentTime());}
    var t=clocks.get(s)+dt/1000;
    clocks.set(s,t);s.setCurrentTime(t);
  }
  function safe(fn,a,b){try{fn(a,b);}catch(e){}}
  function tick(){
    var now=performance.now(),dt=Math.min(now-last,250),run=q;
    last=now;q=[];
    run.forEach(function(x){safe(x.f,now);});
    document.getAnimations().forEach(function(a){safe(stepCss,a,dt);});
    document.querySelectorAll('svg').forEach(function(s){safe(stepSvg,s,dt);});
  }
  window.addEventListener('load',function(){last=performance.now();tick();setInterval(tick,STEP);});
})();`;

// 조각이 재생을 직접 제어하면 끼어들지 않고 브라우저에 그대로 맡긴다
const SELF_CONTROLLED = /play-?state|pauseAnimations|setCurrentTime|getAnimations|\.animate\(/i;

export function canLimitFrames(fragment: string): boolean {
  return !SELF_CONTROLLED.test(fragment);
}
