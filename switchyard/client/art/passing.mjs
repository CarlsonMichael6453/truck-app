// Club trucks cannot ram or trap another player. Fade an overlapping guest's
// body in screen space, keeping every surface on the same mask so the
// player and road can still be seen through the truck's interior.
function footprint({root,g}){
  const s=Math.sin(root.rotation.y),c=Math.cos(root.rotation.y);
  const shift=(g.front+g.rear)*.5,v=root.position;
  return {x:v.x+s*shift,y:v.y,z:v.z+c*shift,s,c,l:(g.front-g.rear)*.5,w:g.half,h:g.top+g.t.sprung};
}
function smooth(x){
  if(x<=0)return 0;
  if(x>=1)return 1;
  return x*x*(3-2*x);
}
export function coverage(driver,other,eye){
  const p=driver.root.position,q=other.root.position;
  if((p.x-q.x)**2+(p.z-q.z)**2>441)return 1;
  const a=footprint(driver),b=footprint(other),dx=a.x-b.x,dz=a.z-b.z;
  // Signed separation on both vehicles' longitudinal and lateral axes.
  const s=Math.abs(b.c*a.s-b.s*a.c),c=Math.abs(b.c*a.c+b.s*a.s);
  const gap=Math.max(
    Math.abs(dx*a.c-dz*a.s)-a.w-c*b.w-s*b.l,
    Math.abs(dx*a.s+dz*a.c)-a.l-s*b.w-c*b.l,
    Math.abs(dx*b.c-dz*b.s)-b.w-c*a.w-s*a.l,
    Math.abs(dx*b.s+dz*b.c)-b.l-s*a.w-c*a.l,
    a.y-b.y-b.h,b.y-a.y-a.h
  );
  let visible=.035+.965*smooth((gap+.34)/.93);
  if(!eye||visible<=.035)return visible;
  // Check the sight line to the driver too. A guest directly under a chase
  // camera can otherwise eclipse it without touching the local bumper.
  let clearance=1;
  for(let i=0;i<14;i++){
    const f=i/14,x=eye.x+(a.x-eye.x)*f-b.x,z=eye.z+(a.z-eye.z)*f-b.z;
    const y=eye.y+(a.y+a.h*.49-eye.y)*f-b.y;
    const d=Math.max(Math.abs(x*b.c-z*b.s)-b.w,Math.abs(x*b.s+z*b.c)-b.l,y-b.h,-y);
    clearance=Math.min(clearance,d);
  }
  return Math.min(visible,.089+.911*smooth((clearance+.19)/.82));
}
export function passing(model){
  const uniform={value:1},seen=new Set();
  model.root.traverse(o=>{
    const m=o.material;
    if(!m||seen.has(m))return;
    seen.add(m);
    const prepare=m.onBeforeCompile,key=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>key+'|sy-passing-1';
    m.onBeforeCompile=function(shader,renderer){
      prepare.call(this,shader,renderer);
      shader.uniforms.syCoverage=uniform;
      shader.fragmentShader='uniform float syCoverage;\n'+shader.fragmentShader.replace(
        /void\s+main\s*\(\s*\)\s*\{/,start=>start+`
          if(syCoverage<.999 && fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>syCoverage)discard;
        `);
    };
    m.needsUpdate=true;
  });
  return (driver,eye)=>uniform.value=driver?coverage(driver,model,eye):1;
}
