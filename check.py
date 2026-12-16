import os,json,math,glob,statistics
def clear(r,x,y):
 w,h=r['size']; d=min(x,y,w-x,h-y)
 for l,t,a,b in r['boxes'].values():
  d=min(d,math.hypot(max(l-x,x-a,0),max(t-y,y-b,0)))
 return d
def visible(r,base):
 x,y,z=r['gold']; w,h=r['size']
 if base:
  x=(x-r['h'][0])/r['cam'][2]+w/2
  y=(y-r['h'][1])/r['cam'][2]+h/2
  z=260
 return sum(clear(r,x+z*math.cos(i*math.pi/180),y+z*math.sin(i*math.pi/180))>0 for i in range(360))/3.6
def check(file):
 data=json.load(open(file)); first=next(r for r in data if r.get('r')==120); ebb=next(r for r in data if r.get('r')==210); end=ebb['born']+ebb['life']
 records=[r for r in data if first['born']<=r['clock']<end]
 m=[r for r in records if r.get('circle')];out=[r for r in data if end<=r['clock']<=end+0.96]
 dt=sorted(b['wall']-a['wall'] for a,b in zip(records,records[1:]))
 clearance=min(clear(r,*r['circle'][:2])-r['circle'][2]-1.3 for r in m)
 hero=min(clear(r,*r['h']) for r in records)
 cams=set(tuple(r['cam']) for r in records)
 print(file, 'spawn/ebb',sum(r.get('r')==120 for r in m),sum(r.get('r')==210 for r in m),'gap',round(clearance,2),'hero',round(hero,1),'cams',len(cams),'p95',round(dt[int(len(dt)*.95)],2),'fps',round(1000/statistics.mean(dt),1))
 if file.startswith(('revised','checked','pair800')):
  assert clearance>0 and hero>25 and first['life']==1.5 and ebb['life']==1.2
  assert len(cams)==len(set(tuple(r['size']) for r in records))
  assert len(set(r.get('announce') for r in records))==1 and first['announce']=='Явился Владыка ночи!'
  assert next(r for r in out if r['clock']>end+1e-6)['cam'][2]>records[-1]['cam'][2]
 if file.startswith('checked'):
  assert all(r['cam'][2]==1 for r in data if r['clock']>end+0.96)
  marks=[r['marks'][0] for r in data if r['marks']]
  assert all(r[:2]==[-520,265] for r in marks)
  assert max(max(r[-2:]) for r in marks)<1e-9
  assert all(r['marks'] for r in out)
  gold=[r for r in records+out if r.get('gold')]
  orig=[visible(r,True) for r in gold];now=[visible(r,False) for r in gold]
  print('mark',len(marks),max(max(r[-2:]) for r in marks),'DPR',set(r['dpr'] for r in records),'release',out[0]['clock'], 'gold',len(gold),round(statistics.mean(orig),1),round(statistics.mean(now),1),'min change pp',min(a-b for a,b in zip(now,orig)))
for file in sorted(glob.glob('old/*/frames.json')+glob.glob('revised/*/frames.json')+glob.glob('pc-before/?.json')+glob.glob('checked/?.json')+glob.glob('pair800/?.json')):check(file)
for folder in ['checked','pair800']:
 for client in ['A','B']:
  frames=json.load(open(folder+'/'+client+'.json'))
  active=[r for r in frames if 540.1<=r['clock']<544.56]
  contacts=0; ray=[]; toastCount=0
  for r in active:
   boxes=r['boxes']; notices=[v for k,v in boxes.items() if k.startswith('info')]
   toastCount=max(toastCount,len(notices))
   for l,t,a,b in notices:
    for key,(x,y,u,v) in boxes.items():
     if key.startswith(('hud-mark','hud-item','hud-dash')) and x<a and u>l and y<b and v>t:contacts+=1
   if r.get('gold'):
    x,y,z=r['gold'];dx=r['h'][0]-x;dy=r['h'][1]-y;d=math.hypot(dx,dy)
    ray.append(clear(r,x+dx*z/d,y+dy*z/d))
  print(folder,client,'toasts',toastCount,'contacts',contacts,'minGoldClearanceTowardHero',round(min(ray),2))
  assert contacts==0 and min(ray)>0
