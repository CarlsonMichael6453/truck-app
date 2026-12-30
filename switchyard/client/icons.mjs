const paths={
  garage:'M2 10V8l10-6 10 6v13H2V10zm4 11V10h12v11M6 14h12M6 17.5h12',
  truck:'M2 15V9h8V5h5l4 5 3 1v6h-2m-4 0H8m-4 0H2v-2m8-5h9M6 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0 0 5m12 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0 0 5',
  drive:'M3 21 8 3m13 18L16 3m-4 0v3m0 4v4m0 4v3',
  crew:'M9 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8M2 21v-2c0-3 3-4 7-4s7 1 7 4v2 M16 5a3.5 3.5 0 0 1 0 7m2 3c3 .5 4 2 4 5',
  paint:'M3 11 12 2l9 9-9 9H9L3 14zm2 0h14M5 2l7 7m9 6-1.5 3a2 2 0 1 0 3 0Z',
  wheel:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-4a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm0-6V6m0 6 5.6-2m-5.6 2 3.5 4.8M12 12l-3.5 4.8M12 12l-5.6-2',
  stance:'M8 3h8m-4 0v3M8 8l8-2m-8 6 8-2m-8 6 8-2m-8 6 8-2m-4 2v2M3 6v13m-2-2 2 2 2-2m-4-9 2-2 2 2m16-2v13',
  bolt:'M14 2 3 14h8l-1 8 11-13h-8z',
  trim:'M8 21h14v-3c0-2-1-3-3-3h-5c-1 0-2-1-2-2L9 5c-1-3-5-3-6 0l3 13c.2 2 1 3 2 3zm-2-9 2 4h5m-5 5v1m11-1v1',
  decal:'M4 3h16a1 1 0 0 1 1 1v10l-7 7H4a1 1 0 0 1-1-1V4zm10 18v-6a1 1 0 0 1 1-1h6M7 11l3-5 3 5m-2-2h4',
  save:'M4 3h13l4 4v14H3V3h1m3 0v6h9V3m1 18v-8H7v8',
  settings:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M9 8a2 2 0 1 0 0-4 2 2 0 1 0 0 4m6 6a2 2 0 1 0 0-4 2 2 0 1 0 0 4m-6 6a2 2 0 1 0 0-4 2 2 0 1 0 0 4',
  sound:'M3 9h4l5-5v16l-5-5H3zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  muted:'M3 9h4l5-5v16l-5-5H3zm13 0 6 6m0-6-6 6',
  undo:'M9 5 3 11l6 6M3 11h11c5 0 7 3 7 8',
  redo:'M15 5l6 6-6 6m6-6H10c-5 0-7 3-7 8',
  next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',arrow:'M3 12h17m-7-7 7 7-7 7',
  down:'m5 8 7 7 7-7',back:'M21 12H4m7-7-7 7 7 7',
  shutter:'M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8q0-1 1-1zm9 10a4 4 0 1 0 0-8 4 4 0 1 0 0 8',
  orbit:'M4 9c-4 3-2 7 7 8 7 .5 11-2 11-5 0-1-.5-2-2-3M7 4a15 15 0 0 0-5 3v4l4-1m6 5a4 4 0 1 0 0-8 4 4 0 1 0 0 8m-2-1 3 3-3 3',
  rev:'M3 19a10 10 0 1 1 18 0zm9-5 5-6M6 14h1m5-9v1m6 8h1m-7 3a1.6 1.6 0 1 0 0-3 1.6 1.6 0 1 0 0 3',
  horn:'M3 8h5l11-4v14L8 14H3zM8 14l2 6H6l-2-6M22 9v4',
  eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 1 0 0 6',
  hide:'m3 3 18 18M9 5c1 0 2-.3 3-.3 6 0 10 7.3 10 7.3s-1 2-3 4m-3 2c-1 .6-3 1.2-4 1.2C6 19.2 2 12 2 12s1-2 3-4',
  light:'M2 7h6m-6 5h6m-6 5h6m5-12c6 0 9 3 9 7s-3 7-9 7c-3 0-3-14 0-14z',
  check:'m4 12 5 5L20 6',close:'M5 5l14 14M19 5 5 19',plus:'M5 12h14m-7-7v14',minus:'M5 12h14',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7',
  download:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',upload:'M12 15V3m-5 5 5-5 5 5M3 15v5h18v-5',
  map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zm6-2v16m6-14v16',
  pin:'M12 22C10 18 4 14 4 9a8 8 0 1 1 16 0c0 5-6 9-8 13zm0-10a3 3 0 1 0 0-6 3 3 0 1 0 0 6',
  flag:'M5 22V4m0 0c6-4 8 4 15 0v10c-7 4-9-4-15 0',
  signal:'M5 3h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H9l-5 4v-4a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3zm2 7h.5m4.5 0h.5m4.5 0h.5',
  reset:'M3 11a9 9 0 1 1 1 6M3 4v7h7',
  info:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20m0-11v6m0-10v.4',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',
  time:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20m0-16v6l4 2',
  pause:'M7 5v14m10-14v14',
  compare:'M12 3v18m-4-4H3V7h5m8 0h5v10h-5',
  weather:'M4 16a4 4 0 1 1 2-7 6 6 0 0 1 12-1 4 4 0 1 1 0 8zm3 3-1 2m6-2-1 2m6-2-1 2',
  grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  medal:'m7 3 5 8 5-8m-5 19a6 6 0 1 0 0-12 6 6 0 1 0 0 12m0-8v4m-2-2h4',
  trophy:'M6 3h12v5a6 6 0 0 1-12 0zm12 2h4c0 5-3 6-5 6M6 5H2c0 5 3 6 5 6m5 3v6m-5 1h10',
  star:'m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  lock:'M5 10h14v11H5zm3 0V7a4 4 0 1 1 8 0v3m-4 4v3',
  exit:'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
  link:'m10 14 4-4M8 8 6 10a5 5 0 1 0 8 8l2-2m0 0 2-2a5 5 0 1 0-8-8L8 8',
  rain:'M7 6h10M6 10h12M5 14h14M4 18h16',
  gamepad:'M9 6h6c4-2 6 2 7 10 0 4-3 4-6 0H8c-3 4-6 4-6 0C3 8 5 4 9 6zm-3 5h5m-2.5-2.5v5m7.5-2.5h.5M18 9h.5',
  zoom:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14m5-2 6 6M7 10h6m-3-3v6',
  shield:'M12 2 3 6v5c0 6 6 10 9 11 3-1 9-5 9-11V6zm-4 9 3 3 5-5',
  bars:'M4 20v-3m5 3v-7m5 7V9m5 11V4',
  expand:'M4 9V4h5m6 0h5v5m0 6v5h-5M4 15v5h5',
  tag:'M2 3h9l11 11-8 8L3 11zM7 7h.4'
};
export function icon(name,size=21){
  return `<svg aria-hidden="true" focusable="false" class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]??paths.info}"/></svg>`;
}
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function button(act,symbol,label,css='',attr='',hidden=false){
  return `<button type="button" data-act="${esc(act)}" class="${css}" aria-label="${esc(label)}" title="${esc(label)}" ${attr}>${symbol?icon(symbol):''}${hidden?'':'<span>'+esc(label)+'</span>'}</button>`;
}
export const round=(act,symbol,label,css='',attr='')=>button(act,symbol,label,'round '+css,attr,true);
export function wheelPreview(id,color='#b5c2c7'){
  const n=[5,5,10,8,9,12,6,5,7,12,6,8][id];
  const stroke=id===5?1.25:id===1?2:4;
  const fan=[4,9,11].includes(id);
  let paths='';
  for(let i=0;i<n;i++){
    const spoke=id===2?'<circle cx="24" cy="12" r="2.6" fill="#1e252e"/>':
      `<path d="M24 23L${[5,1].includes(id)?20:fan?29:24} 8${[5,1].includes(id)?' M24 23L28 8':''}" stroke="${color}" stroke-width="${stroke}"/>`;
    paths+=`<g transform="rotate(${i*360/n} 24 24)">${spoke}${id===3?'<circle fill="#fff0cc" cx="17.2" cy="8" r="1.6"/>':''}</g>`;
  }
  return `<svg class="rim" aria-hidden="true" width="50" height="50" viewBox="0 0 48 48"><circle cx="24" cy="24" r="23" fill="#0c1216"/><circle cx="24" cy="24" r="17" fill="${id===2?color:'#23323c'}" stroke="${color}" stroke-width="2.4"/>${paths}<circle cx="24" cy="24" r="5" fill="${color}"/><circle cx="24" cy="24" r="2.2" fill="#17232e"/></svg>`;
}
