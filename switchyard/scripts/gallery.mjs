// A local, read-only showcase. Every image is an in-game capture or a
// picture card exported by Builds. No network scripts, autoplay or CDNs.
export const shots=[
 ['garage','Ridgehaul Crest in the workshop'],
 ['trail','Expedition kit and lift'],
 ['wheel','Wheel, brake and tire options'],
 ['cab','Steering wheel and dashboard'],
 ['decals','A custom door graphic'],
 ['lineup','Six builds inside the garage'],
 ['pier','Meet at Pier 06'],
 ['relay-cockpit','Driving the crew relay from the cabin'],
 ['convoy','Leaving the pier in a group'],
 ['redspan','Cruising toward Redspan']
];
export const touchShots=[
 ['phone-garage','Workshop'],['phone-retro','Retro paint'],['phone-bridge','Redspan'],['phone-cockpit','Cockpit'],
 ['private-design','Private edit'],['design-preview','Review'],['design-lineup','Shared photo'],['card-edge','Build card']
];
export const clips=[
 ['touch','Take a truck out','phone-bridge','Touch layout, close-up customization and the crossing at Redspan.'],
 ['design','Design for a friend','design-preview','Watch both players. The left driver sends an offer. The right driver decides whether to apply it.'],
 ['workshop','Inside the workshop','trail','Paint, suspension, wheels, cabin trim and a custom livery.'],
 ['crew','Park together','lineup','A live player view and five signed test clients line up for a group photo.'],
 ['cruise','An evening convoy','convoy','Ride with six connected trucks from the pier to Redspan. No timer or checkpoints.'],
 ['relay','Share the route','relay-road','Two drivers trade the lead through the first part of Mill circuit.']
];
export const gifts=[
 ['sunset','Marigold Sundial','Pearl, wire wheels and whitewalls'],
 ['ridge','Ashfall Cairn','A lifted trail setup in sunflower yellow'],
 ['night','Haulwright Twinline','A dark blue heavy hauler']
];
export function gallery(receipts){
  function strip(list,style){
    return '<div class="'+style+'">'+list.map(([id,title])=>`<figure><a href="photos/${id}.jpg"><img loading="lazy" src="photos/${id}.jpg" alt="${title}"></a><figcaption>${title}</figcaption></figure>`).join('')+'</div>';
  }
  function film([id,title,poster,desc],i){
    const r=receipts[id];
    return `<article class="film ${i<2?'portrait':''}">
      <video src="clips/Switchyard-${id}.mp4" aria-label="${title}" playsinline controls preload="none" poster="photos/${poster}.jpg"></video>
      <div><span class="badge">0${i+1} &nbsp; / &nbsp; ${Math.round(r.seconds)} seconds</span>
      <h3>${title}</h3><p>${desc}</p><a class="line" href="clips/Switchyard-${id}.mp4">Open clip ↗</a></div></article>`;
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Switchyard Truck Club · Start here</title>
<link rel="icon" href="type/icon.svg">
<style>
@font-face{font-family:Anton;src:url("type/Anton-Regular.ttf") format("truetype");font-display:swap}
@font-face{font-family:Figtree;src:url("type/Figtree.ttf") format("truetype");font-weight:100 900;font-display:swap}
:root{--base:#0d151a;--deep:#101a21;--panel:#18252f;--ink:#fbf3de;--grey:#b9c9d1;--edge:#344650;--accent:#ff8849;--blue:#79e3cc}
*{box-sizing:border-box}
html{scroll-padding-top:1.2rem}
body{margin:0;color:var(--ink);background:var(--base);font:500 1.04rem/1.5 Figtree,system-ui,sans-serif;-webkit-text-size-adjust:100%}
a{color:inherit;text-underline-offset:.2em}
a:focus-visible,video:focus-visible{outline:3px solid var(--blue);outline-offset:4px}
h1,h2,h3,p,figure{margin:0}
h1,h2,.display{font-family:Anton,Impact,sans-serif;font-weight:400;text-transform:uppercase;line-height:1.06}
p{color:var(--grey);max-width:68ch}p+p{margin-top:.85rem}
strong{color:var(--ink)}code{font-size:.86em;color:var(--blue);overflow-wrap:anywhere}
.wrap{max-width:1296px;padding-inline:clamp(18px,4.5vw,66px);margin:auto}
nav,footer{display:flex;gap:.9rem 1.5rem;align-items:center;justify-content:space-between;flex-wrap:wrap;padding-block:1.35rem}
nav .display{display:flex;align-items:center;gap:.8rem;transform:skew(-9deg);font-size:1.55rem;text-decoration:none}
nav .mark{display:inline-block;width:31px;height:20px;background:repeating-linear-gradient(90deg,var(--accent) 0 7px,transparent 7px 11px);transform:skew(-12deg)}
.links{display:flex;align-items:center;flex-wrap:wrap;gap:.3rem 1.4rem}
.links a{display:inline-flex;align-items:center;min-height:44px;font-size:.97rem;font-weight:730;text-decoration:none}
.links a:hover,.line:hover{color:var(--accent)}
.hero{display:grid;grid-template-columns:.72fr 1.36fr;gap:clamp(18px,3vw,60px);align-items:center;padding-block:clamp(26px,4.2vw,74px);border-block:1px solid var(--edge)}
.hero figure{position:relative}
img,video{display:block;width:100%;height:auto;border-radius:12px;background:var(--panel)}
.hero img{aspect-ratio:16/9;object-fit:cover}
.eyebrow,.badge{display:block;letter-spacing:.125em;font-weight:830;text-transform:uppercase;font-size:.77rem;line-height:1.42;color:var(--accent)}
h1{font-size:clamp(3.35rem,6.1vw,5.4rem);margin:1.06rem 0 1.4rem}
h1 span{color:var(--accent)}
.play,.secondary{display:inline-flex;align-items:center;justify-content:center;gap:1rem;border-radius:10px;min-height:53px;padding:.8rem 1.24rem;font-weight:800;text-decoration:none}
.play{margin:1.55rem 0 .82rem;color:#1a1814;background:var(--accent)}.play:hover{background:#ffab74}
.secondary{border:1px solid var(--edge)}
small,figcaption{display:block;color:var(--grey);font-size:.875rem;line-height:1.45}
figcaption{margin-top:.74rem}
section{padding-block:clamp(38px,5.1vw,74px)}
section+section,footer{border-top:1px solid var(--edge)}
h2{font-size:clamp(2.25rem,4.15vw,3.75rem);margin:.85rem 0 1.1rem}
h3{font-size:1.38rem;line-height:1.2;margin:.52rem 0 .75rem}
.cards,.films,.grid,.steps,.phones{display:grid;gap:26px 20px;margin-top:2.1rem}
.grid,.films{grid-template-columns:repeat(2,minmax(0,1fr))}
.phones{grid-template-columns:repeat(4,minmax(0,1fr));gap:1.5rem clamp(10px,2vw,28px)}
.phones img,.cards img{box-shadow:0 0 0 1px var(--edge)}
.grid img{aspect-ratio:16/9;object-fit:cover}
.steps,.cards{grid-template-columns:repeat(3,minmax(0,1fr))}
.steps article{border-top:3px solid var(--accent);padding:1.05rem .5rem .5rem 0}
.film{border-radius:16px;overflow:hidden;background:var(--panel);border:1px solid var(--edge)}
.film video{object-fit:contain;aspect-ratio:16/9;background:#080f13;border-radius:0}
.film>div{padding:1.5rem}
.film.portrait{display:grid;align-items:center;grid-template-columns:46% 54%}
.film.portrait video{aspect-ratio:auto;height:100%;max-height:415px;min-height:295px}
.line{display:inline-block;margin-top:1.1rem;font-weight:760;color:var(--blue)}
.cards .line{font-size:1.1rem}
.cards p{font-size:.93rem;margin-top:.45rem}
.foot{display:flex;gap:16px;flex-wrap:wrap;margin-top:1.5rem}
@media(max-width:925px){
 .hero{grid-template-columns:1fr 1.25fr}
 .film.portrait{display:block}.film.portrait video{height:360px;max-height:unset}
 .steps{grid-template-columns:1fr}.steps article{padding-top:.65rem}
 .steps p{max-width:100%}
}
@media(max-width:730px){
 .hero{display:flex;align-items:stretch;flex-direction:column;gap:1.6rem}
 h1{font-size:clamp(3.4rem,10.65vw,5.8rem)}
 nav .links,.links{gap:.2rem .97rem}
 nav{padding-block:1.1rem .6rem;gap:.6rem}
 .links a{font-size:.93rem}
 .films,.grid,.cards{grid-template-columns:1fr}
 .phones{grid-template-columns:repeat(2,minmax(0,1fr))}
 .cards img{max-width:450px}
 .play{width:100%}
 footer{padding-bottom:2.5rem}
}
</style>
</head>
<body id="top">
<div class="wrap">
<nav aria-label="Showcase"><a class="display" href="#top"><span class="mark"></span>Switchyard</a><div class="links"><a href="#first">Play</a><a href="#cards">Trade</a><a href="#films">Clips</a><a href="#shots">Photos</a><a href="#notes">QA</a><a href="Switchyard-Guide.html">Guide</a></div></nav>
<main>
<header class="hero">
<div><span class="eyebrow">Truck club &nbsp; / &nbsp; Private build 0.9</span>
<h1>Build a truck.<br><span>Meet at the pier.</span></h1>
<p>Pick any of the 15 trucks. Dial in the stance, fit your favorite wheels and take the coast road to the water.</p>
<a class="play" href="Switchyard-offline.html">Open solo game <span aria-hidden="true">→</span></a>
<small>Use a WebGL 2 browser. The single-file game includes the full solo garage, routes and build cards.</small>
<a class="line" href="clips/Switchyard-Highlights.mp4">Watch ${Math.round(receipts.Highlights.seconds)} seconds of gameplay ↗</a></div>
<figure><a href="photos/lineup.jpg"><img src="photos/lineup.jpg" alt="Six differently customized trucks in the workshop"></a><figcaption>Photo mode · Six connected test drivers on one computer.</figcaption></figure>
</header>
<section id="first">
<span class="eyebrow">01 &nbsp; / &nbsp; Get behind the wheel</span><h2>First trip to Pier 06</h2>
<div class="steps">
<article><h3>Pick a truck</h3><p>Tap the model name to open the fleet. Drag the truck to look around. Try <strong>Wheels</strong>, then <strong>Stance</strong>. Keep a favorite in <strong>Builds</strong>. Everything is available right away.</p></article>
<article><h3>Go for a drive</h3><p>Choose <strong>Cruise</strong>. Slide the steering bar with one thumb and hold Gas with the other. Hold Brake at a stop to reverse. On PC, use <strong>WASD</strong>, <strong>C</strong> for cameras and <strong>M</strong> for the map.</p></article>
<article><h3>Bring a second driver</h3><p>Extract the separate Windows ZIP. Run <strong>Switchyard.exe</strong> and choose <strong>Crew → Host private meet</strong>. On the same PC, open <code>http://127.0.0.1:47321/</code> in another browser profile and use the private code.</p></article>
</div>
<p>Meets run on this PC. Playing from another network needs an approved secure host. No internet rooms or public listings are running.</p>
</section>
<section id="cards">
<span class="eyebrow">02 &nbsp; / &nbsp; Load a ready-made setup</span><h2>Trade a picture</h2>
<p>Save one of these three original PNGs. In the game, choose <strong>Builds → Import</strong>, select the picture and try the truck in 3D. Use it, cancel, or undo the change. The strip at the bottom carries the setup, so keep the full image.</p>
<div class="cards">${gifts.map(([id,title,desc])=>`<article><a href="cards/${id}.png" download="Switchyard-${id}.png"><img loading="lazy" src="cards/${id}.png" alt="Download the ${title} build card"><span class="line">${title} ↓</span></a><p>${desc}</p></article>`).join('')}</div>
</section>
<section id="films">
<span class="eyebrow">03 &nbsp; / &nbsp; Game footage</span><h2>Watch a meet</h2>
<p>These are captures of the playable game with its own sound. Test drivers sent touch, keyboard and virtual controller input. The phone views use simulated screen sizes. Multiplayer ran on loopback.</p>
<div class="films">${clips.map(film).join('')}</div>
</section>
<section id="shots">
<span class="eyebrow">04 &nbsp; / &nbsp; Field notes</span><h2>On a small screen</h2>
<p>Open any picture to see it at its original size. The phone layout puts the model above the parts and keeps the driving controls within reach of both thumbs.</p>
${strip(touchShots,'phones')}
</section>
<section>
<span class="eyebrow">05 &nbsp; / &nbsp; Workshop and coast</span><h2>The wide view</h2>
${strip(shots,'grid')}
</section>
<section id="notes">
<span class="eyebrow">06 &nbsp; / &nbsp; Verification</span><h2>What was tested</h2>
<p>The local checks cover the offline game, the Windows player, private meets, all three routes, editable model exports and save recovery. A simulated phone viewport cannot measure battery life or GPU performance on a phone. Physical iOS and Android checks, public hosting, signing and console certification are still open.</p>
<div class="foot"><a class="secondary" href="Switchyard-Guide.html#play">Player guide</a><a class="secondary" href="Switchyard-Guide.html#changes">Changes</a><a class="secondary" href="Switchyard-Guide.html#qa">Test results</a><a class="secondary" href="Switchyard-Guide.html#network">Rooms &amp; privacy</a><a class="secondary" href="NOTICE.txt">Credits</a></div>
</section>
</main>
<footer><small>Switchyard &nbsp; / &nbsp; KoiFlame Truck Club · Local candidate</small><a href="#top">Back to top ↑</a></footer>
</div>
</body>
</html>
`;
}
