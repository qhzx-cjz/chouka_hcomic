// Rebuild the portable UI without a source library or any private covers.
// The public shelf in index.html stays the source of truth for an ordinary UI build.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name,root),'utf8').replaceAll('\r\n','\n');
const modules = ['csv','game','icons','scenery','store','mask-editor','community',
  'foil-mesh','foil-software','foil-renderer','seal','foil-control','card-motion','main'];
export function bundle(data) {
  const js = modules.map(name => read('src/'+name+'.js')
    .replace(/^import .*;[\r\n]+/gm,'').replace(/^export /gm,'')).join('\n');
  const logo = read('src/wordmark.svg').trim();
  const glyph = logo.slice(logo.indexOf('<g'),logo.lastIndexOf('</svg>')).replace('id="cee"','');
  const foil = read('src/pack.svg').replaceAll('<!--TEETH-->','l4-5 4 5'.repeat(40)).replaceAll('<!--GLYPHS-->',glyph);
  const reverse = read('src/pack-back.svg').replace('<!--FOIL-DEFS-->',foil.match(/<defs>[\s\S]*?<\/defs>/)[0])
    .replace('<!--GLYPHS-->',glyph);
  const cat=foil.match(/<!--CAT-START-->([\s\S]*?)<!--CAT-END-->/)[1];
  const card=read('src/card-back.svg').replace('<!--CAT-->',cat).replaceAll('<!--GLYPHS-->',glyph);
  return read('src/template.html').replace('<!--LOGO-->',logo).replace('<!--WRAPPER-->',foil)
    .replace('<!--REVERSE-->',reverse)
    .replace('<!--CARD-BACK-->',card)
    .replace('/*STYLE*/',()=>read('src/style.css')+'\n'+read('src/card.css'))
    .replace('/*DATA*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
    .replace('/*CODE*/',()=>js);
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const prior=read('index.html');
  const shelf=prior.match(/<script type="application\/json" id="shelf">([\s\S]+?)<\/script>/);
  if(!shelf)throw Error('Missing public shelf');
  const next=bundle(JSON.parse(shelf[1]));
  if(!next.includes(shelf[0]))throw Error('The UI build must preserve the public shelf');
  if(process.argv.includes('--check')){
    if(prior!==next)throw Error('Run node tools/bundle.mjs to refresh index.html');
  }else if(prior!==next)writeFileSync(new URL('index.html',root),next);
}
