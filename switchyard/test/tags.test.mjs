import test from 'node:test';
import assert from 'node:assert/strict';
import {placeTags} from '../client/tags.mjs';
const overlap=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
const tag=(x,y,depth,rank=0)=>({x,y,depth,rank,width:116,height:28});
test('Crowded tags give speech and the convoy leader priority over distant aliases',()=>{
  const group=[tag(144,243,16),tag(150,243,28,1),tag(153,243,8),tag(146,243,49,2),tag(169,244,12),tag(158,247,55)];
  placeTags(group,[],393,852);
  assert.deepEqual(group.filter(t=>t.rect).map(t=>[t.depth,t.rect.bottom]),[[49,243],[28,209]]);
});
test('Driver labels stay within the view and clear the dashboard, buttons and each other',()=>{
  for(const [w,h] of [[320,568],[393,852],[852,393],[1440,900],[248,224]]){
    const hud=[{left:0,right:131,top:0,bottom:182},{left:w-100,right:w,top:h-114,bottom:h}];
    for(let n=0;n<31;n++){
      const entries=Array.from({length:6},(_,i)=>tag((n*77+i*45)%w,(n*84+i*11)%h,i,i%3));
      entries.push({...tag(2,2,0),width:0},{...tag(50,5,1),width:w});
      placeTags(entries,hud,w,h);
      const taken=hud.slice();
      for(const {rect:r,width} of entries){
        if(!width||width>=w)assert.equal(r,null);
        if(!r)continue;
        assert.ok(r.left>=6&&r.top>=6&&r.right<=w-6&&r.bottom<=h-6);
        for(const t of taken)assert.equal(overlap(r,t),false);
        taken.push(r);
      }
    }
  }
});
