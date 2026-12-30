// Every truck remains visible in Crew. In 3D, give the available space
// first to signals and the followed driver, then the closest labels.
export function placeTags(entries,blocked,w,h){
  const taken=blocked.slice();
  entries.sort((a,b)=>b.rank-a.rank||a.depth-b.depth);
  for(const q of entries){
    q.rect=null;
    if(!q.width||!q.height||q.width+12>w||q.height+12>h)continue;
    const left=Math.min(w-q.width-6,Math.max(6,Math.round(q.x-q.width/2)));
    const right=left+q.width;
    let bottom=Math.min(h-6,Math.max(q.height+6,Math.round(q.y)));
    const riseLimit=q.rank===2?87:65;
    for(let i=0;i<=taken.length&&bottom-q.height>=6&&q.y-bottom<=riseLimit;i++){
      const top=bottom-q.height;
      let next=bottom;
      for(const r of taken){
        if(r.left<right+5&&r.right>left-5&&r.top<bottom+6&&r.bottom>top-6)
          next=Math.min(next,Math.floor(r.top-6));
      }
      if(next===bottom){
        q.rect={left,top,right,bottom};taken.push(q.rect);break;
      }
      bottom=next;
    }
  }
}
const road='.top-left,.top-right,.driver-actions,.hotkeys,#runInfo,#minimap,#dash,#steering,#pedals';
export function drawTags(game,now){
  const {others,bubbles,room,prefs,camera}=game;
  if(!others.size&&!bubbles.size)return;
  const entries=[];
  function queue(id,el,truck,talk){
    if(!truck?.root.visible||game.photo){el.hidden=true;return}
    const pt=truck.root.position.clone();
    pt.y+=truck.g.top+truck.g.t.sprung+.61+(talk?.08:0);
    pt.project(camera);
    if(Math.abs(pt.z)>1||Math.abs(pt.x)>1||Math.abs(pt.y)>1){el.hidden=true;return}
    const rank=talk?2:id===game.follow?1:0;
    entries.push({el,pt,rank,depth:pt.z});
  }
  for(const [id,p] of bubbles){
    if(p.until<now){p.el.remove();bubbles.delete(id);continue}
    queue(id,p.el,id==='local'||id===room.self?game.local:others.get(id)?.model,true);
  }
  for(const [id,q] of others){
    if(prefs.hideNames||bubbles.has(id))q.el.hidden=true;
    else queue(id,q.el,q.model,false);
  }
  if(!entries.length)return;
  // Read dimensions as a batch. Hidden tags are only remeasured after
  // changing the text, font settings, or viewport.
  const stage=document.getElementById('labels').getBoundingClientRect();
  const {width:w,height:h}=stage;
  for(const {el} of entries){
    const key=el.textContent+'|'+prefs.big+'|'+w+'|'+h+'|'+document.fonts.status;
    if(el._tagKey!==key||!el._tagSize){
      el._tagKey=key;el._tagSize=null;el.hidden=false;
    }
  }
  const blocked=[];
  const controls=game.mode==='drive'?road:w<744?'#hero,#tools':'#hero>*,#tools';
  for(const item of document.querySelectorAll(controls+',#radio:not(:empty),#toast.visible,#monitor')){
    const r=item.getBoundingClientRect();
    if(!r.width||!r.height)continue;
    blocked.push({left:r.left-stage.left,right:r.right-stage.left,top:r.top-stage.top,bottom:r.bottom-stage.top});
  }
  for(const q of entries){
    const el=q.el;
    const size=el._tagSize||el.getBoundingClientRect();
    q.width=Math.ceil(size.width);q.height=Math.ceil(size.height);
    if(!el._tagSize&&q.width&&q.height)el._tagSize={width:q.width,height:q.height};
    q.x=(q.pt.x+1)*w/2;q.y=(1-q.pt.y)*h/2;
  }
  placeTags(entries,blocked,w,h);
  for(const {el,rect} of entries){
    el.hidden=!rect;
    if(rect)el.style.transform='translate('+rect.left+'px,'+rect.top+'px)';
  }
}
