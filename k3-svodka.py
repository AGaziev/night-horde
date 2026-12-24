# sum.py: every planned pair, wins with a paired interval, how much the card worked, damage taken, falls, the Lord.
import json,glob,os,random,collections,csv
R=os.path.dirname(os.path.abspath(__file__))
def load(c,v): return {int(os.path.basename(f)[:-5]):json.load(open(f)) for f in glob.glob(glob.escape(f'{R}/out/{c}/{v}')+'/*.json')}
mean=lambda a:sum(a)/len(a) if a else 0
def ci(groups,seed=730):
    r=random.Random(seed); n=sum(map(len,groups))
    b=sorted(sum(sum(r.choice(g) for _ in g) for g in groups)/n for _ in range(4000)); return 100*b[100],100*b[-101]
out=[];alld=[]
for c in sorted(os.listdir(R+'/out')):
    A,B=load(c,'base'),load(c,'cand'); ks=sorted(set(A)&set(B)); n=len(ks)
    if not n: continue
    win=lambda D,k:int(D[k]['completion'][0]['win'])
    ok=all(x['completion'][0]['terminal'] and x['completion'][0]['state']=='over' and x['completion'][0]['finishCalls']>=1 for D in(A,B) for x in D.values())
    same=all([m['hero'] for m in A[k]['completion'][0]['moves']]==[m['hero'] for m in B[k]['completion'][0]['moves']] for k in ks)
    d=[win(B,k)-win(A,k) for k in ks]; alld.append(d); lo,hi=ci([d])
    print(f'== {c}: пар {n}, терминальны {ok}, герои совпали {same}, победы {100*mean([win(A,k) for k in ks]):.0f}% -> {100*mean([win(B,k) for k in ks]):.0f}%, разница {100*mean(d):+.1f} [{lo:+.1f}; {hi:+.1f}], изменилось +{d.count(1)} -{d.count(-1)}')
    for name,D in(('до',A),('после',B)):
        L=[D[k]['logs'][0] for k in ks]; M=[m for k in ks for m in D[k]['completion'][0]['moves']]; P=[p for l in L for p in l['team']]; s=lambda key:mean([m['stats'].get(key,0) for m in M])
        F=[l for l in L if l.get('finale')]; why=collections.Counter(str(x.get('from','?')) for p in P for x in (p['deaths'] if isinstance(p['deaths'],list) else []))
        num=lambda v:len(v) if isinstance(v,list) else v or 0
        print(f"   {name}: время {mean([l['time'] for l in L]):.0f}, получено {mean([p['takenTotal'] for p in P]):.0f}, падений {mean([num(p['downs']) for p in P]):.2f}, урон {mean([p['dmg'] for p in P])/1000:.0f} тыс., до Владыки {100*len(F)/n:.0f}%, победа у дошедших {100*mean([int(l['win']) for l in F]):.0f}%")
        print(f"      карта у {100*mean([int('dash' in (m['items'] or [])) for m in M]):.0f}% героев, рангов {mean([(m['items'] or []).count('dash') for m in M]):.1f}, скачек {s('gallop'):.1f}, ударов {s('rode'):.1f}, отброшено {s('shoved'):.1f}; причины {dict(why.most_common(6))}")
if alld:
    lo,hi=ci(alld); f=[x for d in alld for x in d]; print(f'ВСЕГО пар {len(f)}: {100*mean(f):+.1f} [{lo:+.1f}; {hi:+.1f}]')
if os.path.exists(R+'/attempts.csv'):
    a=list(csv.reader(open(R+'/attempts.csv'))); print('попыток',len(a),'сбоев',[x for x in a if x[5]!='0'],'средняя длительность, с: %.0f'%mean([int(x[6]) for x in a]))
