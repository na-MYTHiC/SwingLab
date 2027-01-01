// The old layout, at /classic/. Screenshots of a simulated golfer's first import, Today and plan. Needs the preview running.
//   O=/tmp/shots node tools/check/screens.mjs
import {createRequire} from 'module';import {writeFileSync,mkdirSync} from 'fs';process.argv[2]='lib';
const {chromium}=createRequire('/')('playwright');const {P,make,setSeed}=await import('./golfers.mjs');mkdirSync(process.env.O,{recursive:true});
const H=['Club','Club Speed','Ball Speed','Smash Factor','Attack Angle','Club Path','Face Angle','Face To Path','Dynamic Loft','Spin Loft','Low Point Distance','Impact Offset','Impact Height','Launch Angle','Launch Direction','Spin Rate','Spin Axis','Carry','Total','Side','Curve','Height','Landing Angle'];
const K=['club','clubSpeed','ballSpeed','smashFactor','attackAngle','clubPath','faceAngle','faceToPath','dynamicLoft','spinLoft','lowPointDistance','impactOffset','impactHeight','launchAngle','launchDirection','spinRate','spinAxis','carry','total','side','curve','apexHeight','landingAngle'];
const U={clubSpeed:'mph',ballSpeed:'mph',lowPointDistance:'in',impactOffset:'mm',impactHeight:'mm',carry:'yds',total:'yds',side:'yds',curve:'yds',apexHeight:'ft',spinRate:'rpm'};
const b=await chromium.launch();
for(const [name,file,scheme] of [['25% shanks','shank','dark'],['aimed 4 deg left (club square)','aim','light']]){setSeed(9);const [club,p]=P[name];const s=make(club,30,p);
const csv=[H.join(','),K.map(k=>U[k]?`[${U[k]}]`:'').join(','),...s.map(x=>K.map(k=>x[k]==null?'':typeof x[k]==='number'?Math.round(x[k]*1000)/1000:x[k]).join(','))].join('\n');writeFileSync(`${process.env.O}/${file}.csv`,csv);
const c=await b.newContext({viewport:{width:390,height:844},colorScheme:scheme,deviceScaleFactor:1});const pg=await c.newPage();pg.setDefaultTimeout(5000);pg.on('pageerror',e=>console.log('ERR',e.message));await pg.goto('http://127.0.0.1:4300/classic/');
await pg.locator('input[type=file]').first().setInputFiles(`${process.env.O}/${file}.csv`);await pg.waitForTimeout(1500);await pg.screenshot({path:`${process.env.O}/${file}-1.png`});
console.log(await pg.evaluate(()=>document.body.innerText.slice(0,500)));
await pg.getByText('See what to work on').click();await pg.waitForTimeout(2500);await pg.screenshot({path:`${process.env.O}/${file}-2.png`,fullPage:true});
await pg.getByRole('button',{name:/^Practice 7/}).click({timeout:4000});await pg.waitForTimeout(700);await pg.getByRole('button',{name:/^Start/}).click();await pg.waitForTimeout(900);await pg.screenshot({path:`${process.env.O}/${file}-3.png`});const cta=pg.getByRole('button',{name:/next|done|continue|skip/i}).first();const bl=await cta.innerText().catch(()=>'-');await cta.click().catch(()=>{});await pg.waitForTimeout(900);await pg.screenshot({path:`${process.env.O}/${file}-4.png`});console.log(bl,'---PRACTICE',await pg.evaluate(()=>document.body.innerText.slice(0,2500)));await c.close()}
await b.close();
