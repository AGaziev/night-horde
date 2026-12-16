"""Analysis 18c.1. Requires a sealed archive. Never imports or starts the game."""
import collections
import hashlib
import json
from pathlib import Path
import statistics
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
DIGEST = 'e72039a8e214b927e8ebeab0deefd595661fad6c54800afbe3ee8cbfdc030583'
HEAD = 'dbf7f9adbb7e4c16b0c42c1b1b3d905841cf28b4'


def check(ok, label):
    if not ok:
        raise ValueError(label)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path, expected=None):
    if expected:
        check(digest(path) == expected, str(path))
    return json.loads(path.read_bytes())


def load(archive, plan):
    state = read(archive/'checkpoint.json')
    check(state['state'] in ('COMPLETE','INCOMPLETE') and state['manifest'] == DIGEST, 'unsealed')
    seal = read(archive/'seal.json')
    index = read(archive/'index.json', seal['index'])
    check(index['manifest'] == DIGEST and index['state'] == state['state'], 'manifest')
    env = read(archive/'environment.json', index['environment'])
    check(env['node'] == plan['node'] and env['manifest'] == DIGEST, 'environment')
    if archive.name.startswith('replication18c-'):
        check(env['head'], 'replication head')
    else:
        check(env['head'] == HEAD, 'original head')
    for file, value in plan['hashes'].items():
        check(digest(archive/'source'/file) == value, file)
    files = {}
    for name, start_sha, status_sha in index['files']:
        folder = archive/name
        start = read(folder/'start.json', start_sha)
        status = read(folder/'status.json', status_sha)
        check(name not in files and start['manifest'] == DIGEST, name)
        for key in ('stdout','stderr'):
            check(digest(folder/key) == status[key], name + key)
        files[name] = (start, status)
    for name in plan['controls']:
        check(files[name][1]['status'] == 'OK', name)
    valid = {}
    for group in ('T','H'):
        valid[group] = all(files.get(f'{pos:03}',(None,{}))[1].get('status') == 'OK'
                           for pos,_,g,_,_ in plan['positions'] if g == group)
    if (archive/'divergence.json').exists():
        seed = read(archive/'divergence.json')['seed']
        for pos,_,group,s,_ in plan['positions']:
            if s == seed:
                valid[group] = False
    rows = []
    for pos, block, group, seed, arm in plan['positions']:
        if not valid[group]:
            continue
        name = f'{pos:03}'
        start, status = files[name]
        check([start[x] for x in ('position','group','seed','arm')] == [pos,group,seed,arm], name)
        check(start['cmd'][4:] == ['--random-seed='+str(seed)] + plan['args'], name)
        data = read(archive/name/'stdout',status['stdout'])
        rows.append(summarize(data, start, status, plan['history']))
    return rows, valid, files['client'][1]['status'] == 'OK', state, seal


def summarize(data, start, status, history):
    c, = data['completion']
    log, = data['logs']
    t = data['trace']
    check(c['terminal'] is True and c['state']=='over' and c['finishCalls']==1, 'completion')
    check(c['logId']==log['id']==status['logId'] and c['win']==log['win'], 'log')
    check((log['v'],log['mode'],log['map'],log['runLength'])==('v65','lunch','field',600), 'game')
    check([p['hero'] for p in log['team']]==['knight','ranger'], 'heroes')
    check(t['input']==[start[k] for k in ('seed','arm','group')], 'trace')
    e = t['events']
    check(all(x['n']==n for n,x in enumerate(e)), 'event order')
    opened = [x for x in e if x['type']=='reveal']
    picks = [x for x in e if x['type']=='action' and x['act']=='pick']
    draws = [x for x in e if x['type']=='draw' and x['prevent']]
    check(not draws or start['arm']=='C', 'suppression')
    check(start['arm']!='A' or not any(x['type']=='swap' for x in e), 'arm A')
    states = [x for x in t['inventory'] if x['pid']==1]

    def first(predicate):
        return next((s['k'] for s in states if predicate(s['weapons'])),None)

    early = first(lambda w: ('bomb' in w and 'frost' in w) or 'icebomb' in w)
    made = first(lambda w:'icebomb' in w)
    check((made is not None)==any(d[1]=='icebomb' for d in log['team'][0]['duos']), 'duo')
    check(states[-1]['weapons']==t['finish'][0]['weapons'], 'finish')
    row = {k:start[k] for k in ('position','group','seed','arm')}
    row.update(early=int(early is not None and early<=9000), earlyK=early,
               made=int(made is not None), madeK=made, retained=int('icebomb' in states[-1]['weapons']),
               both3K=first(lambda w:w.get('bomb',0)>=3 and w.get('frost',0)>=3),
               iceOffers=sum(x['pid']==1 and x['card']['kind']=='duo' and x['card']['id']=='icebomb' for x in opened),
               win=int(log['win']), grade=log['grade'], finale=int(log['finale'] is not None),
               duo=int(any(p['duos'] for p in log['team'])), control=int(t['ordinaryControlTicks']>0),
               controlTicks=t['ordinaryControlTicks'], damage=sum(b['dmg'] for b in log['bosses']),
               downs=[(p['pid'],d[0],d[1]) for p in log['team'] for d in p['downs']],
               lifts=sum(len(p['ups']) for p in log['team']), rescues=sum(p['ach']['revives'] for p in log['team']),
               saves=sum(len(p['saves']) for p in log['team']),
               midpoint=[len(x['weapons']) for x in t['midpoint']] if t['midpoint'] else None,
               prevented=[[x['k'],x['pid'],x['original']] for x in draws],
               debits=sum(bool(x.get('debit')) for x in e),
               published=sum(x['type']=='published' for x in e), stdout=status['stdout'])
    for part in ('bomb','frost'):
        row[part+'K'] = first(lambda w:part in w)
        row[part+'LossK'] = next((b['k'] for a,b in zip(states,states[1:])
                                if part in a['weapons'] and part not in b['weapons']),None)
        row[part+'Shows'] = sum(x['pid']==1 and x['base'] and x['card']['id']==part for x in opened)
        row[part+'Taken'] = sum(x['pid']==1 and x['card']['kind']=='weapon' and x['card']['id']==part
                                and part not in x['before']['weapons'] for x in picks)
        row[part+'Swaps'] = sum(x['pid']==1 and x['type']=='published' and x['original']==part and x['k']<9000 for x in e)
    for seat in (1,2):
        recent = set().union(*(h['sim'+str(seat)] for h in history))
        shown = {x['instance']:x['card']['id'] for x in opened if x['base'] and x['pid']==seat and x['k']<9000}
        taken = [shown[x['instance']] for x in picks if x['instance'] in shown and x['k']<9000]
        row[str(seat)] = [len(shown),sum(id in recent for id in shown.values()),len(taken),sum(id in recent for id in taken)]
    row['resources'] = {key:status[key] for key in ('wall','cpuUs','maxRSSKiB','ticks','lateTicks',
                        'cpuPerTickUs','lateCpuPerTickUs','wallMs','lateWallMs')}
    return row


def binary(triples):
    fields = ['early','made','win','duo','control','retained','finale']
    arrays = {f:[[t[a][f] for a in 'ABC'] for t in triples] for f in fields}
    code = """
import { profile, wilson } from '../issue-18b/intervals.mjs';
import { readFileSync } from 'node:fs';
const result = {};
for (const [field,rows] of Object.entries(JSON.parse(readFileSync(0,'utf8')))) {
    const n = rows.length;
    const values = result[field] = {};
    for (const [i,key] of [...'ABC'].entries()) {
        const k = rows.filter(row => row[i]).length;
        values[key] = {k,n,p:k/n,ci:wilson(k,n)};
    }
    for (const [i,j,scale,key] of [[1,2,1,'CB'],[0,2,1,'CA'],[0,2,.75,'C75A'],[0,1,1,'BA']]) {
        const cells = [0,0,0,0];
        for (const row of rows) cells[2*row[i]+row[j]]++;
        values[key] = {cells, effect:rows.reduce((s,row) => s+row[j]-scale*row[i],0)/n,ci:profile(cells,scale)};
    }
}
console.log(JSON.stringify(result));
"""
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',code],
                      input=json.dumps(arrays).encode(), cwd=HERE))


def novelty(triples):
    x = np.asarray([[[t[a][s] for s in '12'] for a in 'ABC'] for t in triples],dtype=np.int64)
    check(x.shape==(60,3,2,4),'H')
    idx = np.random.Generator(np.random.PCG64(1865999)).integers(0,60,size=(20000,60),dtype=np.int64)
    result = {'indices':hashlib.sha256(idx.tobytes()).hexdigest()}
    for key, values in [('both',x.sum(axis=2)),('1',x[:,:,0]),('2',x[:,:,1])]:
        total = values.sum(axis=0)
        boot = values[idx,:,:2].sum(axis=1)
        p = np.divide(boot[:,:,1],boot[:,:,0],out=np.full((20000,3),np.nan),where=boot[:,:,0]!=0)
        point = [int(r)/int(n) if n else None for n,r,*_ in total]
        out = result[key] = {'totals':total.tolist(),'P':point,
                             'zeroRows':(values[:,:,0]==0).sum(axis=0).tolist()}
        for i,j,name in ((0,2,'AC'),(0,1,'AB'),(2,1,'CB')):
            delta = p[:,i]-p[:,j]
            missing = int(np.isnan(delta).sum())
            effect = None if None in [point[i],point[j]] else point[i]-point[j]
            out[name] = dict(effect=effect,undefined=missing,
                             ci=None if missing or effect is None else np.quantile(delta,[.025,.975],method='linear').tolist())
    return result


def describe(rows):
    out = {}
    for a in 'ABC':
        group = [r for r in rows if r['arm']==a]
        def times(key, subset):
            v = [r[key]/30 for r in subset if r[key] is not None]
            return [len(v),statistics.median(v) if v else None]
        description = {key:sum(r[key] for r in group) for key in
            ('lifts','rescues','saves','damage','controlTicks','iceOffers','debits','published',
             'bombShows','bombTaken','bombSwaps','frostShows','frostTaken','frostSwaps')}
        description.update({key:times(key,group) for key in ('both3K','madeK','bombK','frostK')})
        early = [r for r in group if r['early']]
        downs = [d for r in group for d in r['downs']]
        midpoint = [r['midpoint'] for r in group if r['midpoint']]
        description.update(earlyK=times('earlyK',early), downCount=len(downs),
            lateOnly=sum(r['earlyK'] is not None and r['earlyK']>9000 for r in group),
            lostFirst=sum(any(r[a+'LossK'] is not None and
                              (r[b+'K'] is None or r[a+'LossK']<r[b+'K'])
                              for a,b in [('bomb','frost'),('frost','bomb')]) for r in group),
            minutes=collections.Counter(int(d[1]//60)+1 for d in downs),
            causes=collections.Counter(d[2] for d in downs),
            grades=collections.Counter(r['grade'] for r in group),
            midN=len(midpoint), midAvg=[statistics.mean(v) for v in zip(*midpoint)],
            suppressed=sum(len(r['prevented']) for r in group),
            withSuppression=sum(bool(r['prevented']) for r in group),
            allyFirst=sum(bool(r['prevented']) and r['prevented'][0][1]==2 for r in group))
        out[a] = description
    return out


def evaluate(rows,group,client):
    pairs = collections.defaultdict(dict)
    for r in rows:
        pairs[r['seed']][r['arm']] = r
    triples = [pairs[k] for k in sorted(pairs)]
    check(len(triples)==(96 if group=='T' else 60) and all(set(t)==set('ABC') for t in triples),'coverage')
    stats = binary(triples)
    result = dict(binary=stats,summary=describe(rows))
    changes = {}
    for field in ('early','made','win','duo','control'):
        for sign in (-1,1):
            diff = [t for t in triples if t['C'][field]-t['B'][field]==sign]
            firsts = [t['C']['prevented'][0] if t['C']['prevented'] else None for t in diff]
            changes[field+('Gain' if sign==1 else 'Loss')] = dict(
                seeds=[t['B']['seed'] for t in diff],
                first=collections.Counter(str(x[1])+'/'+x[2] if x else 'none' for x in firsts),
                noDirect=sum(not any(pid==1 and part in ('bomb','frost') for _,pid,part in t['C']['prevented']) for t in diff))
    result['changes'] = changes
    result['teamReview'] = [key for key in ('duo','control') if stats[key]['CB']['effect'] < -.10]
    if group == 'T':
        result['gain'] = stats['early']['CB']['ci'][0]>0
        result['restoration'] = {field:(
            stats[field]['A']['k']>=30 and stats[field]['CA']['ci'][0]>=-.10 and stats[field]['C75A']['ci'][0]>=0
        ) for field in ('early','made')}
    else:
        lo,hi = stats['win']['CB']['ci']
        result['smallWinDifference'] = lo>=-.075 and hi<=.075
        result['novelty'] = novelty(triples) if client else None
        ci = result['novelty']['both']['AC']['ci'] if client else None
        result['preserved'] = ci[0]>0 if ci else None
    return result


def main():
    archive, dest = map(Path,sys.argv[1:])
    plan = read(HERE/'manifest.json',DIGEST)
    check(digest(HERE.parent/'issue-18b/intervals.mjs')==plan['hashes']['pm/issue-18b/intervals.mjs'],'profile')
    rows, valid, client, state, seal = load(archive,plan)
    report = dict(analysis=plan['analysis']['version'],numpy=np.__version__,manifest=DIGEST,
                  valid=valid,client=client,seconds=state['used'],seal=seal)
    for group in ('T','H'):
        if valid[group]:
            report[group] = evaluate([r for r in rows if r['group']==group],group,client)
    if rows:
        resources = [r['resources'] for r in rows]
        report['resources'] = dict(wall=sum(r['wall'] for r in resources),cpu=sum(r['cpuUs'] for r in resources)/1e6,
            peakKiB=max(r['maxRSSKiB'] for r in resources),withoutLate=sum(r['lateTicks']==0 for r in resources))
        for prefix in ('','late'):
            tickKey = 'lateTicks' if prefix else 'ticks'
            cpuKey = 'lateCpuPerTickUs' if prefix else 'cpuPerTickUs'
            wallKey = 'lateWallMs' if prefix else 'wallMs'
            series = [r for r in resources if r[tickKey]]
            count = sum(r[tickKey] for r in series)
            report['resources'][prefix or 'all'] = dict(ticks=count,
                cpuPerTickUs=sum(r[tickKey]*r[cpuKey] for r in series)/count,
                avgMs=sum(r[tickKey]*r[wallKey]['avg'] for r in series)/count,
                medianP99Ms=statistics.median(r[wallKey]['p99'] for r in series),
                maxMs=max(r[wallKey]['max'] for r in series)) if count else None
    dest.mkdir()
    for name,obj in [('rows',rows),('report',report)]:
        path = dest/(name+'.json')
        path.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,indent=2)+'\n')
        print(path.name,digest(path))


if __name__ == '__main__':
    main()
