# Recomputes the medians in the file medians.mjs wrote, without the app's code.
import json,statistics as st,sys
bad=0;rs=[]
for p in json.load(open(sys.argv[1])):
  for i,k in ((0,'carry'),(1,'side'),(2,'smash'),(3,'ftp')):
    v=[r[i] for r in p['raw'] if r[i] is not None]
    if p[k] is None or len(v)<3 or p['n']!=len(p['raw']): continue
    m=st.median(v)
    if abs(m-p[k])>0.02: bad+=1; print('DIFF',p['f'],p['club'],k,m,p[k])
  s=[r[1] for r in p['raw'] if r[1] is not None]
  if len(s)>=6:
    m=st.median(s);mad=1.4826*st.median([abs(x-m) for x in s]);sd=st.stdev(s); rs.append(p['sideMad']/sd)
    print(f"{p['f'][:16]:17}{p['club']:4} n{len(s):3} raw{len(p['raw'])}/{p['n']} side mad {p['sideMad']:.1f} check {mad:.1f} sd {sd:.1f} range {max(s)-min(s):.0f} width {p['width'] or 0:.0f}")
print('median differences',bad,'mad/sd range',min(rs),max(rs))
