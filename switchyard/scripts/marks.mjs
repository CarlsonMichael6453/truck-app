// Four-times antialiased geometric mark matching the hand-drawn SVG.
import {deflateSync,crc32} from 'node:zlib';
function word(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(kind,buf){
  const data=Buffer.concat([Buffer.from(kind),buf]);
  return Buffer.concat([word(buf.length),data,word(crc32(data))]);
}
export function mark(n){
  const pixels=Buffer.alloc(n*(n*4+1));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let r=0,g=0,b=0,a=0;
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const u=(x+(i+.5)/4)*128/n,v=(y+(j+.5)/4)*128/n;
      const dx=Math.max(0,Math.abs(u-64)-38),dy=Math.max(0,Math.abs(v-64)-38);
      if(dx*dx+dy*dy>26*26)continue;
      const k=u-(95-v)*26/62-14;
      const line=v>=33&&v<95&&k>=0&&k<76&&k%28<20;
      const color=line?(k>=56?0xfff3d7:0xff813d):0x14232c;
      a++;r+=color>>16;g+=(color>>8)&255;b+=color&255;
    }
    const offset=y*(n*4+1)+x*4+1;
    if(a)pixels.set([Math.round(r/a),Math.round(g/a),Math.round(b/a),Math.round(255*a/16)],offset);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([word(n),word(n),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
export function icon(){
  const sizes=[16,24,32,48,64,128,256];
  const header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
  let pos=header.length;
  const blobs=sizes.map((n,i)=>{
    const b=mark(n),at=6+16*i;header[at]=header[at+1]=n&255;
    header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);
    header.writeUInt32LE(b.length,at+8);header.writeUInt32LE(pos,at+12);
    pos+=b.length;return b;
  });
  return Buffer.concat([header,...blobs]);
}
