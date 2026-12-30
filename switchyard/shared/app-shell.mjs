// Closed list. Test captures, source files and other files in a build folder
// never become public assets of the room service.
export const clips=['engine_idle','engine_mid','engine_high','horn','door_clunk','tailgate','thud_a','skid_a'];
export const shell=Object.freeze([
  'NOTICE.txt','index.html','game.css','game.js','icon.svg','app.webmanifest',
  'icon-192.png','icon-512.png','favicon.ico','fonts/Anton-Regular.ttf','fonts/Figtree.ttf',
  ...clips.map(name=>'audio/'+name+'.wav')
]);
