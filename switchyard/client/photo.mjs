// Canvas 2D filters are missing on some WebKit builds. Apply the same sRGB
// operations for a captured photo on those devices, once per shutter press.
export const filters=['Natural','Warm','Film','Silver'];
export const fxFilters=['none','sepia(.26) saturate(1.2) contrast(1.05)','saturate(.81) contrast(1.19) brightness(.91)','grayscale(1) contrast(1.18)'];
export function tintPixels(pixels,filter){
  if(!filter)return pixels;
  const saturation=[1,1.2,.81,0][filter];
  const contrast=[1,1.05,1.19,1.18][filter],brightness=filter===2?.91:1;
  for(let i=0;i<pixels.length;i+=4){
    let r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    if(filter===1){
      const x=.74*r+.26*(.393*r+.769*g+.189*b);
      const y=.74*g+.26*(.349*r+.686*g+.168*b);
      const z=.74*b+.26*(.272*r+.534*g+.131*b);
      r=x;g=y;b=z;
    }
    const value=(.2126*r+.7152*g+.0722*b)*(1-saturation);
    const slope=saturation*contrast*brightness;
    const add=((value-127.5)*contrast+127.5)*brightness;
    pixels[i]=r*slope+add;pixels[i+1]=g*slope+add;pixels[i+2]=b*slope+add;
  }
  return pixels;
}
export function transferPhoto(canvas,source,filter){
  const ctx=canvas.getContext('2d');
  const native=typeof ctx.filter==='string';
  if(native)ctx.filter=fxFilters[filter];
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
  if(!native&&filter){
    const data=ctx.getImageData(0,0,canvas.width,canvas.height);
    tintPixels(data.data,filter);ctx.putImageData(data,0,0);
  }
}
