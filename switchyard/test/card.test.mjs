import test from 'node:test';
import assert from 'node:assert/strict';
import {punch,unpackCard,cardImage} from '../shared/card-code.mjs';
import {factory,fleet,options,ranges} from '../shared/catalog.mjs';

test('build cards round trip all 15 models, full colors, negative ranges and every boundary',()=>{
  for(const spec of fleet){
    const stock=factory(spec.id);
    assert.deepEqual(unpackCard(punch(stock)),stock);
    for(const edge of [0,1]){
      const b={...stock,paint:edge?'#000000':'#ffffff',accent:edge?'#038a9d':'#ffb001'};
      for(const [k,v] of Object.entries(options))b[k]=edge?v.length-1:0;
      for(const [k,v] of Object.entries(ranges))b[k]=v[edge];
      const data=punch(b);
      assert.equal(data.length,48*4);
      assert.deepEqual(unpackCard(data),b);
    }
  }
  const capital={...factory(),paint:'#ABCDE0'};
  assert.equal(unpackCard(punch(capital)).paint,'#abcde0');
  assert.throws(()=>punch({...factory(),name:'secret'}));
});
test('card rejects truncated and every single-bit-corrupted punch strip',()=>{
  const original=punch(factory());
  for(let i=0;i<192;i++){
    const data=original.slice();data[i]^=1;
    assert.equal(unpackCard(data),null);
  }
  for(const bad of [null,[],original.slice(0,190),new Uint8Array(192),new Uint8Array(192).fill(255)])assert.equal(unpackCard(bad),null);
});
test('admit small 4:5 JPEG and PNG only, rejecting oversized, truncated and animated input',()=>{
  const header=new Uint8Array(50),d=new DataView(header.buffer);
  d.setUint32(0,0x89504e47);d.setUint32(4,0x0d0a1a0a);d.setUint32(8,13);d.setUint32(12,0x49484452);
  d.setUint32(16,1080);d.setUint32(20,1350);d.setUint32(37,0x49444154);
  assert.deepEqual(cardImage(header),{width:1080,height:1350,mime:'image/png'});
  assert.equal(cardImage(header.slice(0,41)),null);
  d.setUint32(37,0x6163544c);assert.equal(cardImage(header),null);
  d.setUint32(37,0x49444154);d.setUint32(16,30000);assert.equal(cardImage(header),null);
  const jpeg=new Uint8Array(50);
  jpeg.set([255,216,255,224,0,4,0,0,255,194,0,17,8,0x03,0x20,0x02,0x80]);
  assert.deepEqual(cardImage(jpeg),{width:640,height:800,mime:'image/jpeg'});
  jpeg[4]=255;assert.equal(cardImage(jpeg),null);
  assert.equal(cardImage(new TextEncoder().encode('<svg width="1080" height="1350" />')),null);
  assert.equal(cardImage(new Uint8Array(8388609)),null);
});
