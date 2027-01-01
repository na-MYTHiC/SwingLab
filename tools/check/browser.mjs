// The OLD layout, at /classic/; the live one is checked by layout.mjs.
// Clicks through the whole app in a real browser: every screen at four widths in
// both themes, accessibility, tap sizes, import, backup, old saved data.
// Needs `pnpm build` and the preview running (see CLAUDE.md). Two halves, side by side:
//   node tools/check/browser.mjs 0/2      node tools/check/browser.mjs 1/2
import {createRequire} from 'module';import {readFileSync,readdirSync,mkdirSync} from 'fs';import {tmpdir} from 'os';import {fileURLToPath} from 'url';
const pw=createRequire('/')('playwright');const R=fileURLToPath(new URL('../../',import.meta.url));const S=`${tmpdir()}/swinglab-check`;mkdirSync(S,{recursive:true});
const AXE=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');const U='http://127.0.0.1:4300/classic/';
const b=await pw.chromium.launch(); const bad=[]; const ok=[]; const T=(n,c,x='')=>c?ok.push(n):bad.push(`${n} ${x}`);
const page=async(o={})=>{const c=await b.newContext({viewport:{width:390,height:844},acceptDownloads:true,...o});const p=await c.newPage();p.on('pageerror',e=>bad.push('PAGEERROR '+e.message));p.on('console',m=>m.type()==='error'&&bad.push('CONSOLE '+m.text()));await p.goto(U);return p;};
const sample=async p=>{await p.getByText('Look around with sample').click();await p.getByRole('button',{name:'See what to work on'}).click();await p.waitForTimeout(250)};
const tab=async(p,t)=>{await p.locator('.tabs button',{hasText:t}).click();await p.waitForTimeout(120)};
const add=async(p,fs)=>{if(await p.locator('.tabs').count())await p.locator('.tabs button',{hasText:'Today'}).click();await p.locator('input[type=file]').first().setInputFiles(fs);const r=p.getByRole('button',{name:'See what to work on'});await r.waitFor({timeout:2500}).catch(()=>{});if(await r.count()){await r.click();await p.waitForTimeout(250)}};
const audit=async(p,l)=>{ await p.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true)); if(!await p.evaluate(()=>!!window.axe))await p.addScriptTag({content:AXE});
 const r=await p.evaluate(async()=>{const top=[...document.querySelectorAll('[role=dialog]')].pop()||document.body;
  const v=(await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa']})).violations.map(x=>x.id+' '+x.nodes[0].html.slice(0,110)+' '+(x.nodes[0].any[0]?.message||'').slice(0,120));
  const small=[...top.querySelectorAll('button,summary,label.button,label.link,[role=button] rect')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&e.tagName!=='rect'&&r.height<43.5}).map(e=>e.outerHTML.slice(0,70));
  const of=document.documentElement.scrollWidth>innerWidth+1||top.scrollWidth>top.clientWidth+1; const nan=/NaN|undefined|Infinity|\[object/.exec(top.innerText);
  const tiny=[...top.querySelectorAll('*')].filter(e=>e.children.length===0&&e.textContent.trim()&&!e.closest('.sr-only,.tabs')&&parseFloat(getComputedStyle(e).fontSize)<15).map(e=>e.outerHTML.slice(0,60));
  return {v,small,of,nan:nan&&nan[0],tiny}});
 T('axe '+l,!r.v.length,r.v.join('|'));T('tap '+l,!r.small.length,r.small.join('|'));T('overflow '+l,!r.of);T('nan '+l,!r.nan,r.nan);T('type '+l,!r.tiny.length,r.tiny.slice(0,3).join('|'));};
const jobs=[];
for(const scheme of['dark','light'])for(const w of[360,390,768,1280])jobs.push(async()=>{const l=`${scheme}/${w}`;const p=await page({viewport:{width:w,height:w>700?860:740},colorScheme:scheme});await p.waitForTimeout(300);await audit(p,l+'/welcome');await sample(p);
 for(const t of['Today','Clubs','Sessions','Your game']){await tab(p,t);await audit(p,`${l}/${t}`);}
 await tab(p,'Today');await p.locator('.button.main').click();await p.waitForTimeout(250);await audit(p,l+'/plan');await p.getByRole('button',{name:'Start',exact:true}).click();await p.waitForTimeout(250);await audit(p,l+'/run');await p.goBack();await p.goBack();await p.waitForTimeout(100);
 await tab(p,'Clubs');await p.locator('.club-card').first().click();await p.waitForTimeout(250);await audit(p,l+'/club');await p.goBack();
 await tab(p,'Sessions');await p.locator('.rows button.row').nth(1).click();await p.waitForTimeout(250);await audit(p,l+'/combine');await p.goBack();await p.getByLabel('Settings').click();await p.waitForTimeout(250);await audit(p,l+'/settings');
 await p.goBack();await tab(p,'Your game');await p.locator('.wall button').last().click();await audit(p,l+'/badge');await p.context().close();});
// flows
jobs.push(async()=>{const p=await page();await sample(p);
 const fold=await p.locator('.button.main').boundingBox();T('button above tab bar',fold.y+fold.height<844-68,JSON.stringify(fold));
 T('one main button',await p.locator('.button.main').count()===1);
 const first=await p.locator('h1').innerText();await p.locator('.leak').first().click();await p.waitForTimeout(150);const second=await p.locator('h1').innerText();T('focus changes',first!==second);await p.reload();await p.waitForTimeout(500);T('focus survives reload',await p.locator('h1').innerText()===second);
 await p.locator('.button.main').click();await p.getByRole('button',{name:'Start',exact:true}).click();await p.locator('.check').first().click();await p.locator('.runner-nav .main').click();await p.waitForTimeout(1200);const ti=await p.locator('.runner h1').innerText();
 await p.reload();await p.waitForTimeout(500);await p.locator('.button.main').click();await p.getByRole('button',{name:'Carry on where'}).click();await p.waitForTimeout(200);T('run survives reload',await p.locator('.runner h1').innerText()===ti);T('focus block second',ti.length>5,ti);
 await p.getByRole('button',{name:'Pause'}).click();const t1=await p.locator('.runner-time').innerText();await p.waitForTimeout(1300);T('pause holds',t1===await p.locator('.runner-time').innerText());await p.getByRole('button',{name:'Resume'}).click();
 await p.locator('.runner-nav .main').click();await p.locator('.runner-nav .main').dblclick();T('finish',/^Practice done/.test(await p.locator('.runner h1').innerText()));await p.waitForTimeout(900);await p.getByRole('button',{name:'Done'}).click();await p.waitForTimeout(300);T('done returns to today',await p.locator('[role=dialog]').count()===0&&await p.locator('.tabs [aria-current]').innerText()==='Today');
 T('run cleared',await p.evaluate(()=>localStorage.getItem('swinglab.run'))===null);
 await p.locator('.button.main').click();await p.waitForTimeout(100);await p.keyboard.press('Escape');await p.waitForTimeout(200);T('escape closes',await p.locator('[role=dialog]').count()===0);T('focus returns',await p.evaluate(()=>document.activeElement?.className||'').then(c=>c.includes('main')));
 await p.context().close();});
jobs.push(async()=>{const p=await page();await sample(p);await tab(p,'Sessions');const n=()=>p.locator('.rows button.row').count();T('six',await n()===6);await p.locator('.rows button.row').first().click();
 const [d]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Share as'}).click()]);await d.saveAs(S+'/share.png');T('share png',readFileSync(S+'/share.png').length>50000);
 await p.getByRole('button',{name:'Delete session'}).click();await p.waitForTimeout(300);T('deleted',await n()===5);await p.getByRole('button',{name:'Undo'}).click();await p.waitForTimeout(200);T('undo',await n()===6);
 await p.getByLabel('Settings').click();const [k]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Save a backup'}).click()]);await k.saveAs(S+'/backup.json');await p.getByRole('button',{name:'Remove the samples'}).click();await p.waitForTimeout(300);T('samples gone -> welcome',await p.getByText('Level up your golf').isVisible());
 T('no stale page',await p.locator('[role=dialog]').count()===0);
 await add(p,S+'/backup.json');await p.waitForTimeout(600);T('restore on first screen',await p.locator('.tabs').isVisible());await tab(p,'Sessions');T('restored six',await n()===6);await p.context().close();});
jobs.push(async()=>{const p=await page();const f=n=>({name:n,mimeType:'text/csv',buffer:readFileSync(R+'samples/1-range-slicer.csv')});await add(p,f('a.csv'));await p.locator('.tabs').waitFor();await add(p,f('b.csv'));await p.waitForTimeout(300);await tab(p,'Sessions');T('copy recognised',await p.locator('.rows button.row').count()===1);
 await add(p,{name:'x.csv',mimeType:'text/csv',buffer:Buffer.from('hello')});await p.waitForTimeout(300);T('bad file explained',await p.getByRole('alert').isVisible());
 await tab(p,'Clubs');const a=await p.locator('.ask output').innerText();const g=await p.locator('.grip').boundingBox();await p.mouse.move(g.x+40,g.y+34);await p.mouse.down();await p.mouse.move(g.x+40,g.y-60,{steps:4});await p.mouse.up();T('flag drags',a!==await p.locator('.ask output').innerText());
 await p.locator('.field .club').last().click();await p.waitForTimeout(300);T('club from field',await p.locator('[role=dialog]').count()===1);const c=await p.locator('[role=dialog] .field .shot').first().boundingBox();await p.mouse.click(c.x+5,c.y+5);await p.waitForTimeout(100);T('tap a ball',/yards,/.test(await p.locator('[role=dialog] .side').innerText()));await p.context().close();});
jobs.push(async()=>{const p=await page();await sample(p);const open=()=>p.locator('main .button.main').click(),dl=()=>p.locator('[role=dialog]').count();const nap=()=>p.waitForTimeout(220);
 await open();await nap();await p.goBack();await nap();await p.goForward();await nap();T('forward shows nothing odd',await dl()===0);await open();await nap();await p.goBack();await nap();T('back after forward closes',await dl()===0);
 const store=()=>p.evaluate(()=>localStorage.getItem('swinglab.targets.v1'));await open();await nap();T('looking saves nothing',await store()===null);await p.getByRole('button',{name:'Start',exact:true}).click();await nap();const t1=await store();T('start saves targets',/7i/.test(t1));await p.locator('.runner-nav .main').click();await p.getByRole('button',{name:'Leave'}).click();await nap();await p.goBack();await nap();
 await p.locator('.leak').first().click();await nap();T('carry on offered',await p.getByRole('button',{name:/Carry on with 7-iron/}).isVisible());await open();await nap();T('other plan warns',await p.getByText('part way through 7-iron direction').isVisible());T('targets untouched by looking',await store()===t1);
 await p.getByRole('button',{name:'Carry on where'}).click();await nap();T('resumes block 2',/2 of 3/.test(await p.locator('[role=dialog]').last().innerText()));
 await p.goBack();await nap();await p.goBack();await nap();await add(p,R+'samples/9-shot-analysis-export.csv');await p.waitForTimeout(500);await tab(p,'Sessions');T('samples leave when yours arrive',await p.locator('.rows button.row').count()===1);await tab(p,'Today');T('run survives new session',await p.getByRole('button',{name:/Carry on with 7-iron/}).isVisible());
 await add(p,{name:'x.csv',mimeType:'text/csv',buffer:Buffer.from('hello')});await nap();T('error shown',await p.getByRole('alert').isVisible());await tab(p,'Clubs');T('error clears on tab',await p.getByRole('alert').count()===0);
 await p.context().close();});
// data written by v1.18.0
jobs.push(async()=>{const data=JSON.parse(readFileSync(new URL('./saved-by-v1.18.json',import.meta.url),'utf8'));const p=await page();await p.evaluate(d=>{for(const k in d)localStorage.setItem(k,d[k])},data);await p.reload();await p.waitForTimeout(700);await tab(p,'Sessions');T('v1.18 sessions load',await p.locator('.rows button.row').count()===6,Object.keys(data).join());await p.context().close();});
// each file alone, every screen
for(const f of ['samples','fixtures'].flatMap(d=>readdirSync(R+d).filter(x=>x.endsWith('.csv')).map(x=>`${d}/${x}`)))jobs.push(async()=>{const p=await page();await add(p,R+f);await p.locator('.tabs').waitFor({timeout:4000}).catch(()=>bad.push('no import '+f));
 for(const t of['Today','Clubs','Sessions','Your game']){await tab(p,t);const x=await p.locator('main').innerText();T(`${f} ${t}`,!/NaN|undefined|Infinity/.test(x)&&x.length>20,x.slice(0,80));if(t==='Today')await p.screenshot({path:`${S}/f-${f.replace(/\W/g,'_')}.png`});if(t==='Clubs')await p.screenshot({path:`${S}/c-${f.replace(/\W/g,'_')}.png`});}
 await tab(p,'Today');await p.locator('.button.main').click();await p.waitForTimeout(150);T(f+' plan',await p.locator('.timeline li').count()>=2);await p.goBack();await tab(p,'Sessions');await p.locator('.rows button.row').first().click();await p.waitForTimeout(250);T(f+' session',!/NaN|undefined/.test(await p.locator('[role=dialog]').innerText()));await p.context().close();});
const [si,sn]=(process.argv[2]||'0/1').split('/').map(Number);const q=[...jobs.entries()].filter(([i])=>i%sn===si);await Promise.all(Array.from({length:4},async()=>{while(q.length){const [i,j]=q.shift();try{await j()}catch(e){bad.push(`JOB ${i} ${e.message.split('\n')[0]} ${(e.stack.match(/browser.mjs:\d+:\d+/)||[''])[0]}`)}}}));
console.log(ok.length,'passed;',bad.length,'failed');for(const x of [...new Set(bad)].slice(0,45))console.log('-',x.slice(0,330));await b.close();
