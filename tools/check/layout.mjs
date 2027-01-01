// The live layout in a real browser: every screen at four widths in both themes,
// accessibility, tap and type sizes, import, sharing, delete, backup, offline, and
// data saved by older versions. Needs `pnpm build` and the preview running.
//   node tools/check/layout.mjs
import {createRequire} from 'module';import {readFileSync,mkdirSync} from 'fs';import {tmpdir} from 'os';import {fileURLToPath} from 'url';
const pw=createRequire('/')('playwright');const R=fileURLToPath(new URL('../../',import.meta.url));const S=`${tmpdir()}/swinglab-check`;mkdirSync(S,{recursive:true});
const AXE=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');const U='http://127.0.0.1:4300/';
const b=await pw.chromium.launch();const bad=[];let ok=0;const T=(n,c,x='')=>{if(c)ok++;else bad.push(`${n} ${x}`)};
const page=async(o={})=>{const c=await b.newContext({viewport:{width:390,height:844},acceptDownloads:true,reducedMotion:'reduce',...o});const p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>bad.push('PAGEERROR '+e.message));p.on('console',m=>m.type()==='error'&&!/ERR_INTERNET/.test(m.text())&&bad.push('CONSOLE '+m.text()+' '+m.location().url));await p.goto(U);return p};
const nap=(p,t=250)=>p.waitForTimeout(t);
const begin=async p=>{await p.getByText('Look around with sample').click();await p.getByRole('button',{name:'See what to work on'}).click();await nap(p,500)};
const tab=async(p,t)=>{await p.locator('.tabs button',{hasText:t}).click();await nap(p)};
const ask=async(p,q)=>{await p.getByLabel('Ask about your shots').fill(q);await p.keyboard.press('Enter');await nap(p,350)};
const audit=async(p,l)=>{await p.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));if(!await p.evaluate(()=>!!window.axe))await p.addScriptTag({content:AXE});
 const r=await p.evaluate(async()=>{const top=[...document.querySelectorAll('[role=dialog]')].pop()||document.body;
  const v=(await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa']})).violations.map(x=>x.id+' '+x.nodes[0].html.slice(0,110)+' '+(x.nodes[0].any[0]?.message||'').slice(0,140));
  const small=[...top.querySelectorAll('button,summary,label.button,a.button,.nx-add')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height<43.5}).map(e=>e.outerHTML.slice(0,90));
  const of=document.documentElement.scrollWidth>innerWidth+1||top.scrollWidth>top.clientWidth+1;const nan=/NaN|undefined|Infinity|\[object/.exec(top.innerText);
  const tiny=[...top.querySelectorAll('*')].filter(e=>e.children.length===0&&e.textContent.trim()&&!e.closest('.sr-only,.tabs')&&parseFloat(getComputedStyle(e).fontSize)<15).map(e=>e.outerHTML.slice(0,80));
  return {v,small,of,nan:nan&&nan[0],tiny}});
 T('axe '+l,!r.v.length,r.v.join('|'));T('tap '+l,!r.small.length,r.small.slice(0,3).join('|'));T('overflow '+l,!r.of);T('nan '+l,!r.nan,r.nan);T('type '+l,!r.tiny.length,r.tiny.slice(0,3).join('|'))};
const jobs=[];
for(const scheme of['dark','light'])for(const w of[360,390,768,1280])jobs.push(async()=>{const l=`${scheme}/${w}`;const p=await page({viewport:{width:w,height:w>700?860:740},colorScheme:scheme});await audit(p,l+'/welcome');await begin(p);await audit(p,l+'/coach');
 for(const q of['how do I fix it','each club','my 7 iron','how far','which club from 150','close to tour','what costs','my lofts','7 iron strike','copy it'])await ask(p,q);await audit(p,l+'/answers');
 await tab(p,'Shots');await audit(p,l+'/shots');await p.locator('.nx-chips button').nth(1).click();for(const v of['Behind','Side on','Strike','Above']){await p.getByRole('button',{name:v,exact:true}).click();await nap(p,150)}await audit(p,l+'/club');
 await p.locator('.nx-tile').first().click();await audit(p,l+'/number');await p.locator('.nx-bars').click({position:{x:60,y:30}});await audit(p,l+'/shot');
 await tab(p,'Practice');await audit(p,l+'/practice');await p.getByRole('button',{name:'Start',exact:true}).click();await nap(p);await audit(p,l+'/run');await p.goBack();await nap(p);
 await tab(p,'Your game');await audit(p,l+'/game');await p.getByLabel('Settings').click();await nap(p);await audit(p,l+'/settings');await p.context().close()});
const count=async p=>{await tab(p,'Shots');await p.locator('.nx-pick').click();const n=await p.locator('.nx-days button').count()-1;await p.locator('.nx-pick').click();return n};
jobs.push(async()=>{const p=await page();await begin(p);T('six sessions',await count(p)===6);
 const before=await p.locator('.stage .s-tag').count();T('clubs are named',before>1);await p.locator('.stage .s-tag').first().click();await nap(p);T('a name picks its club',await p.locator('.nx-chips button[aria-pressed=true]').innerText().then(t=>!/^All/.test(t)));
 await p.locator('.nx-bars').focus();await p.keyboard.press('ArrowRight');await nap(p);T('keys walk the shots',/Shot 1 of/.test(await p.locator('.nx-reel').innerText()));await p.keyboard.press('Escape');
 const [d]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Share as'}).click()]);await d.saveAs(S+'/share3.png');T('share',readFileSync(S+'/share3.png').length>50000);
 await p.getByRole('button',{name:'Delete session'}).click();await nap(p);T('deleted',await count(p)===5);await p.getByRole('button',{name:'Undo'}).click();await nap(p);T('undo',await count(p)===6);
 await tab(p,'Your game');await p.getByLabel('Settings').click();const [k]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Save a backup'}).click()]);await k.saveAs(S+'/backup3.json');await p.getByRole('button',{name:'Remove the samples'}).click();await nap(p,400);
 T('empty again',await p.getByText('Ask your shots').isVisible());await p.locator('input[type=file]').first().setInputFiles(S+'/backup3.json');await nap(p,600);T('restored',await count(p)===6);
 await tab(p,'Coach');const h=await p.locator('h1').innerText();await ask(p,'what costs');await p.locator('.costs button[aria-pressed=false]').first().click();await nap(p);T('choosing a problem moves the headline',await p.locator('h1').first().innerText()!==h);
 await tab(p,'Practice');await p.getByRole('button',{name:'Start',exact:true}).click();await nap(p);await p.locator('.runner-nav .main').click();await nap(p,1200);const at=await p.locator('.runner h1').innerText();await p.reload();await nap(p,500);await tab(p,'Practice');await p.getByRole('button',{name:'Carry on where'}).click();await nap(p);T('a practice survives a reload',await p.locator('.runner h1').innerText()===at);await p.context().close()});
jobs.push(async()=>{const p=await page();await p.locator('input[type=file]').first().setInputFiles({name:'x.csv',mimeType:'text/csv',buffer:Buffer.from('hello')});await nap(p);T('bad file explained',await p.getByRole('alert').isVisible());
 await p.locator('input[type=file]').first().setInputFiles(R+'samples/1-range-slicer.csv');await p.getByRole('button',{name:'See what to work on'}).click();await nap(p);T('own file',await count(p)===1);await p.context().close()});
jobs.push(async()=>{const p=await page();await begin(p);const kept=await p.waitForFunction(async()=>{const want=performance.getEntriesByType('resource').map(e=>e.name).filter(u=>/woff2|\.js$|\.css$/.test(u));for(const u of want)if(!await caches.match(u))return false;return want.length>2},null,{timeout:10000,polling:200}).then(()=>true,()=>false);T('everything kept for offline',kept);await p.context().setOffline(true);await p.reload();await nap(p,700);T('offline',await p.locator('.talk').isVisible());await p.context().close()});
// Data written by 1.18, and the same sessions in both layouts.
jobs.push(async()=>{const data=JSON.parse(readFileSync(new URL('./saved-by-v1.18.json',import.meta.url),'utf8'));const p=await page();await p.evaluate(d=>{for(const k in d)localStorage.setItem(k,d[k])},data);await p.reload();await nap(p,700);
 const n=JSON.parse(data['swinglab.sessions.v1']);const want=(n.sessions??n).length;T('old data opens',await p.locator('.talk').isVisible());T('old sessions all there',await count(p)===want,`${want}`);await tab(p,'Practice');await tab(p,'Your game');
 await p.getByLabel('Settings').click();await p.getByRole('link',{name:'Use the old layout'}).click();await nap(p,700);await p.locator('.tabs button',{hasText:'Sessions'}).click();await nap(p);T('old layout has them',await p.locator('.rows button.row').count()===want);
 await p.getByLabel('Settings').click();await p.getByRole('link',{name:'Use the new layout'}).click();await nap(p,700);T('and back',await p.locator('.talk').isVisible());await p.goto(U+'next/');await nap(p,900);T('the trial address opens the app',p.url()===U);await p.context().close()});
const queue=[...jobs];await Promise.all([0,1,2].map(async()=>{while(queue.length){try{await queue.shift()()}catch(e){bad.push('THREW '+String(e).slice(0,400))}}}));
await b.close();console.log(bad.slice(0,40).join('\n'));console.log(`${ok} passed; ${bad.length} failed`);process.exit(bad.length?1:0);
