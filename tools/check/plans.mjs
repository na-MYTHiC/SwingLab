// Builds every plan for every simulated golfer and looks for nonsense in it.
//   node tools/check/plans.mjs
process.argv[2]='lib';const {P,make,mk,setSeed,A,C}=await import('./golfers.mjs');
let bad=[],n=0;const bl=x=>JSON.stringify(x);
for(const [name,[club,p]] of Object.entries(P))for(const cnt of [6,12,30])for(let k=0;k<3;k++){setSeed(k*71+cnt);const s=mk(make(club,cnt,p));const {report}=A.read(s,[s]);
 for(const f of [...A.causes(report),null])for(const d of [60,120]){n++;const pl=A.planFor(report,f,d);const t=pl.blocks.reduce((a,b)=>a+b.minutes,0);
  if(/NaN|undefined|null yds|Infinity/.test(bl(pl).replace(/:null/g,'')))bad.push([name,f?.id,d,'NaN text']);
  if(f&&t>d*1.1||f&&t<d*.7)bad.push([name,f?.id,d,'minutes '+t]);
  if(f&&d>=60&&!pl.blocks.some(b=>b.addresses.includes(f.id)))bad.push([name,f.id,d,'no block']);
  if(f&&cnt>=30&&!pl.blocks.some(b=>b.targets.length))bad.push([name,f.id,d,'no targets']);
  for(const b of pl.blocks)for(const x of b.targets)if(x.comparator==='at-most'?x.value>x.baseline:x.value<x.baseline)bad.push([name,f?.id,d,'target worse than now',x.metric,x.value,x.baseline]);}}
console.log('plans',n,'problems',bad.length);const g={};for(const b of bad){const k=b.slice(1).join('|');g[k]=(g[k]||0)+1}console.log(Object.entries(g).slice(0,25));
