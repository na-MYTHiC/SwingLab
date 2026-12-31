// Is the most expensive problem ranked first? Compares the app's cost for each
// simulated golfer with the shots they really lose over 6,000 simulated swings.
//   node tools/check/cost.mjs
process.argv[2]='lib';const {P,make,mk,setSeed,A,C}=await import('./golfers.mjs');
const T=[[0,1],[3,1.15],[6,1.45],[10,1.7],[15,1.85],[20,1.95],[30,2.1],[80,2.85]];const sf=f=>{if(f>=80)return Math.min(3.6,2.85+(f-80)*.0035);for(let i=1;i<T.length;i++)if(f<=T[i][0])return T[i-1][1]+(T[i][1]-T[i-1][1])*(f-T[i-1][0])/(T[i][0]-T[i-1][0])};
const wide=y=>{y=Math.abs(y);return y<=15?0:y<=35?(y-15)/20*.25:Math.min(1.2,.25+(y-35)/25*.75)};
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
function round(club,p){setSeed(5);const n=6000;const g=make(club,n,p);const flown=g.filter(s=>!(p.bad&&+s.id.slice(club.length)<n*p.bad));const aim=med(flown.map(s=>s.carry));const badShare=1-flown.length/n;
 const fl=flown.reduce((t,s)=>t+(club==='Dr'?wide(s.side)-.035/13*(s.carry-230):sf(3*Math.hypot(s.side,s.carry-aim))-.02/9*(s.carry-150)),0)/flown.length;
 return fl+badShare*.75}
const uses={'7i':9,Dr:13};const base={'7i':round('7i',{}),Dr:round('Dr',{})};const rows=[];
for(const [name,[club,p]] of Object.entries(P)){if(/clean|spin low|down 4|hits up/.test(name))continue;const truth=(round(club,p)-base[club])*uses[club];let est=0,K=15;for(let k=0;k<K;k++){setSeed(300+k*991);const s=mk(make(club,40,p));const {report}=A.read(s,[s]);const f=A.causes(report)[0];est+=f?report.priorities.find(q=>q.finding===f).impact.courseStrokes:0}rows.push([name,truth,est/K])}
rows.sort((a,b)=>b[1]-a[1]);for(const r of rows)console.log(r[0].padEnd(34),'true',r[1].toFixed(2),' app',r[2].toFixed(2));
let c=0,t=0;for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)if(rows[i][1]-rows[j][1]>.4){t++;if(rows[i][2]>=rows[j][2])c++}for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)if(rows[i][1]-rows[j][1]>.4&&rows[i][2]<rows[j][2])console.log('   wrong:',rows[i][0],'should beat',rows[j][0]);console.log('pairs that differ by >0.4 shots, right order:',c+'/'+t);
