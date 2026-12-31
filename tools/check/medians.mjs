// Writes the app's medians beside the raw shots, for medians.py to check.
//   node tools/check/medians.mjs /tmp/m.json && python3 tools/check/medians.py /tmp/m.json
import * as C from '../../packages/core/dist/index.js'; import {readdirSync,readFileSync,writeFileSync} from 'fs';
const R=new URL('../../samples/',import.meta.url).pathname,o=[];for(const f of readdirSync(R).filter(x=>x.endsWith('.csv'))){const s=C.ingest({name:f,text:readFileSync(R+f,'utf8')},{handedness:'right'}).session;const r=C.diagnoseSession(s);
for(const p of r.profiles)o.push({f,club:p.club,n:p.representativeCount,targets:p.distinctTargets,carry:p.carry.median,carryMad:p.carry.mad,side:p.side.median,sideMad:p.side.mad,width:p.dispersion?.width,smash:p.smashFactor.median,ftp:p.faceToPath.median,raw:s.shots.filter(x=>x.club===p.club&&!x.flags.length).map(x=>[x.carry,x.side,x.smashFactor,x.faceToPath])});}
writeFileSync(process.argv[2],JSON.stringify(o));
