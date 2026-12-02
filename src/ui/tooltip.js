import { anchoredPosition, anchoredSpacing } from './anchored-position.js';

// Adapted from BooMO components/tooltip.js; one delegated instance per document.
export function createTooltip({document=globalThis.document,window=globalThis.window,getComputedStyle=globalThis.getComputedStyle,requestAnimationFrame=globalThis.requestAnimationFrame,cancelAnimationFrame=globalThis.cancelAnimationFrame,setTimeout=globalThis.setTimeout,clearTimeout=globalThis.clearTimeout,textFor=element=>element.dataset.tooltip}={}){
  if(document._checkoTooltip)return document._checkoTooltip;
  const cleanups=[];let destroyed=false;
  const listen=(target,type,handler,options)=>{target.addEventListener(type,handler,options);cleanups.push(()=>target.removeEventListener(type,handler,options));};
  const tooltip=document.createElement("div");
  tooltip.id="checko-tooltip";tooltip.className="ui-tooltip";tooltip.setAttribute("role","tooltip");tooltip.setAttribute("aria-hidden","true");document.body.append(tooltip);
  const label=document.createElement("span"),shortcut=document.createElement("kbd");label.className="ui-tooltip-label";shortcut.className="ui-tooltip-shortcut ui-capsule ui-capsule-small ui-capsule-gray";shortcut.hidden=true;tooltip.append(label,shortcut);
  let hovered=null,focused=null,anchor=null,timer=0,closeTimer=0,frame=0,spacing;
  const trigger=target=>target instanceof window.Element?target.closest("[data-tooltip]"):null;
  const valid=element=>{
    if(destroyed||!element?.isConnected||!element.dataset.tooltip?.trim()||element.matches(":disabled,[data-tooltip-suppressed]")||element.closest("[inert]"))return false;
    const modal=[...document.querySelectorAll('[aria-modal="true"]:is(.is-open,.is-sequence-closing)')].at(-1);
    return !modal||modal.contains(element)||(modal._focusCompanions||[]).some(companion=>companion.contains(element));
  };
  function detachDescription(){
    if(anchor){
      const ids=(anchor.getAttribute("aria-describedby")||"").split(/\s+/).filter(id=>id&&id!==tooltip.id);
      if(ids.length)anchor.setAttribute("aria-describedby",ids.join(" "));else anchor.removeAttribute("aria-describedby");
    }
  }
  function hide(){
    clearTimeout(timer);clearTimeout(closeTimer);closeTimer=0;cancelAnimationFrame(frame);detachDescription();
    anchor=null;tooltip.classList.remove("is-visible");tooltip.setAttribute("aria-hidden","true");
  }
  function position(){
    if(!valid(anchor)||document.hidden||!anchor.getClientRects().length||getComputedStyle(anchor).visibility==="hidden"){hide();return false;}
    const rect=anchor.getBoundingClientRect();
    tooltip.classList.toggle('is-multiline',anchor.dataset.tooltipMultiline==='true');
    if(rect.bottom<=0||rect.top>=window.innerHeight||rect.right<=0||rect.left>=window.innerWidth){hide();return false;}
    const text=textFor(anchor);
    if(label.textContent!==text)label.textContent=text;
    const key=anchor.dataset.tooltipShortcut?.trim()||"";if(shortcut.textContent!==key)shortcut.textContent=key;if(shortcut.hidden!==!key)shortcut.hidden=!key;
    const { left, top } = anchoredPosition(rect, tooltip, window, spacing, { side:anchor.dataset.tooltipSide });
    tooltip.style.left=`${left}px`;tooltip.style.top=`${top}px`;
    return true;
  }
  function track(){if(position())frame=requestAnimationFrame(track);}
  function show(){
    spacing=anchoredSpacing(getComputedStyle(tooltip));
    if(!position())return;
    const ids=new Set((anchor.getAttribute("aria-describedby")||"").split(/\s+/).filter(Boolean));ids.add(tooltip.id);anchor.setAttribute("aria-describedby",[...ids].join(" "));
    tooltip.setAttribute("aria-hidden","false");tooltip.classList.add("is-visible");frame=requestAnimationFrame(track);
  }
  function activate(next){
    if(!valid(next)){
      // Bridge small gaps between adjacent triggers without blinking off.
      if(tooltip.classList.contains("is-visible")&&valid(anchor)){if(!closeTimer)closeTimer=setTimeout(hide,120);}
      else hide();
      return;
    }
    clearTimeout(closeTimer);closeTimer=0;
    if(next===anchor)return;
    const handoff=tooltip.classList.contains("is-visible");
    clearTimeout(timer);cancelAnimationFrame(frame);detachDescription();anchor=next;
    if(handoff)show();else timer=setTimeout(show,360);
  }
  const update=()=>activate(hovered||(focused?.matches(":focus-visible")?focused:null));
  listen(document,"pointerover",event=>{hovered=trigger(event.target);update();});
  listen(document,"pointerout",event=>{if(hovered&&!hovered.contains(event.relatedTarget)){hovered=null;update();}});
  listen(document,"focusin",event=>{focused=trigger(event.target);update();});
  listen(document,"focusout",event=>{if(focused&&!focused.contains(event.relatedTarget)){focused=null;update();}});
  listen(document,"pointerdown",hide,true);
  listen(document,"keydown",event=>{if(event.key==="Escape")hide();});
  listen(window,"blur",()=>{hovered=null;focused=null;hide();});
  listen(document,"visibilitychange",()=>{if(document.hidden)hide();});
  const api={hide,destroy(){if(destroyed)return;destroyed=true;hide();hovered=null;focused=null;cleanups.forEach(cleanup=>cleanup());tooltip.remove();delete document._checkoTooltip;}};
  document._checkoTooltip=api;return api;
 }
