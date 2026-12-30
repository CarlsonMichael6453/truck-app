// Visible punch strip on a Switchyard build card. 48 columns x 4 rows.
// Format 1 fixes the field order, offsets and widths independently of UI
// order. This is data for *one build*, never an invite, script or URL.
import {validBuild} from './catalog.mjs';
const vehicles=['ridgehaul-summit','ridgehaul-crest','veldt-meridian','northline-harbor','kestrel-talon',
  'fieldstone-quarry','fieldstone-ledger','halcyon-broadside','pebble-wren','ashfall-cairn',
  'vesper-lowline','haulwright-twinline','marigold-sundial','keel-deckhand','hexline-sextant'];
const fields=[
  ['finish',3],['body',2],['grille',2],['roof',2],['wheel',4],['rim',3],['tire',3],['rubber',3],
  ['diameter',4,16],['springs',2],['lift',4,-3],['offset',4],['damping',4],
  ['bumper',2],['lamps',2],['bed',3],['exhaust',2],['engine',2],['cabin',3],['trim',2],
  ['seat',2],['wheelGrip',2],['stripe',3],['decal',3],['number',7],['badgeSize',7,60],
  ['badgeX',6,-25],['badgeY',6,-18],['stripeHeight',5,-15],['light',3],['neon',3],['tint',2],['mirrors',2]
];
// CRC-16/CCITT-FALSE catches damaged or cropped images. It conveys no trust.
// The decoded values still have to pass all catalog constraints.
function check(data){
  let crc=65535;
  for(let i=0;i<176;i++){
    const top=(crc>>>15)^data[i];
    crc=(crc<<1)&65535;
    if(top)crc^=0x1021;
  }
  return crc;
}
export function punch(b){
  if(!validBuild(b)||!vehicles.includes(b.id))throw Error('Not a supported setup');
  const data=new Uint8Array(192);
  let i=0;
  function add(n,width){
    if(n<0||n>=2**width)throw Error('Out of range');
    for(let k=width-1;k>=0;k--)data[i++]=(n>>>k)&1;
  }
  add(0x5359,16);add(0,1);
  add(vehicles.indexOf(b.id),4);
  for(const key of ['paint','accent'])add(parseInt(b[key].slice(1),16),24);
  for(const [key,width,offset=0] of fields)add(b[key]-offset,width);
  add(check(data),16);
  if(i!==192)throw Error('Card version');
  return data;
}
export function unpackCard(data){
  if(!(data instanceof Uint8Array)||data.length!==192||data.some(b=>b>1))return null;
  let i=0;
  function take(width){
    let n=0;
    for(let k=0;k<width;k++)n=n*2+data[i++];
    return n;
  }
  if(take(16)!==0x5359||take(1)!==0)return null;
  const b={id:vehicles[take(4)]};
  for(const key of ['paint','accent'])b[key]='#'+take(24).toString(16).padStart(6,'0');
  for(const [key,width,offset=0] of fields)b[key]=take(width)+offset;
  if(take(16)!==check(data)||!validBuild(b))return null;
  return b;
}
// Bound the decoded surface before handing bytes to the browser. No SVG,
// web pages, animation formats or remote locations are accepted as cards.
export function cardImage(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<32||bytes.length>8388608)return null;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  function size(width,height,mime){
    if(width<320||width>2160||height<398||height>2702||Math.abs(height-1.25*width)>2)return null;
    return {width,height,mime};
  }
  if(view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a&&view.getUint32(8)===13&&view.getUint32(12)===0x49484452){
    for(let i=8;i+12<=bytes.length;){
      const k=view.getUint32(i+4),len=view.getUint32(i);
      if(i+12+len>bytes.length||k===0x6163544c)return null;
      if(k===0x49444154)return size(view.getUint32(16),view.getUint32(20),'image/png');
      i+=12+len;
    }
  }
  if(view.getUint16(0)===0xffd8){
    let i=2;
    while(i+9<bytes.length&&bytes[i]===255){
      if(bytes[i+1]===255){i++;continue}
      const marker=bytes[i+1],len=view.getUint16(i+2);
      if(len<2||i+2+len>bytes.length||marker===0xda||marker===0xd9)return null;
      if([0xc0,0xc1,0xc2].includes(marker)&&len>=8)return size(view.getUint16(i+7),view.getUint16(i+5),'image/jpeg');
      i+=len+2;
    }
  }
  return null;
}
