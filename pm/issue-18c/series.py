"""One local session. Entry only after coordinator approves digest and exclusive window."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import signal
import subprocess as sp
import sys
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PLAN = HERE / 'manifest.json'
clock = time.monotonic
sha = lambda b: hashlib.sha256(b).hexdigest()


def require(value):
    if not value:
        raise ValueError('integrity')


def git(*args):
    return sp.check_output(['git', *args], cwd=ROOT).decode().strip()


def save(path, data):
    with path.open('x') as out:
        json.dump(data, out, ensure_ascii=False, separators=(',', ':'))
        out.write('\n')


def validate(raw, seed, arm, group):
    data = json.loads(raw)
    log, = data['logs']
    c, = data['completion']
    require(c['terminal'] is True and c['state'] == 'over' and c['finishCalls'] == 1)
    require(c['logId'] and c['logId'] == log['id'] and c['runLength'] == 600)
    t = data['trace']
    require(t['input'] == [seed, arm, group])
    require(t['ticks'] == c['iterations'] and len(t['finish']) == 2)
    require(bool(t['midpoint']) == (round(c['time']*30) >= 9000))
    require(isinstance(t['events'], list) and isinstance(t['inventory'], list))
    require(len(t['inventory']) >= 2 and len(log['team']) == 2)
    require(bool(t['lateTicks']) == bool(data.get('tick')))
    pending, visible, published = set(), set(), set()
    k = picks = 0
    for i, e in enumerate(t['events']):
        require(e['n'] == i and k <= e['k'] <= t['ticks'])
        k = e['k']
        require(e['uid'] == 'sim' + str(e['pid']))
        inst = e.get('instance')
        if e['type'] == 'swap':
            pending.add(inst)
        elif e['type'] in ('lost','published'):
            pending.remove(inst)
            require((e['type'] == 'published') == (inst in published))
        elif e['type'] == 'lvl':
            require(len(e['instances']) == len(e['packet'].get('choices') or []))
            published.update(e['instances'])
        elif e['type'] == 'reveal':
            require(inst in published and inst not in visible)
            visible.add(inst)
        elif e['type'] == 'action':
            require(inst in visible)
            picks += e['act'] == 'pick'
    require(not pending and picks == sum(x['source'] == 'pick' for x in t['inventory']))
    res = data['resources']
    return dict(logId=c['logId'], cpuUs=res['userCPUTime']+res['systemCPUTime'],
                maxRSSKiB=res['maxRSS'], lateWallMs=data.get('tick'),
                **{key:t[key] for key in ('ticks','lateTicks','cpuPerTickUs','lateCpuPerTickUs','wallMs')})


class Session:
    def __init__(self, path, digest, playwright):
        self.entered = clock()
        self.plan = json.loads(PLAN.read_bytes())
        self.digest = digest
        require(sha(PLAN.read_bytes()) == digest and len(self.plan['positions']) == 468)
        self.out = path
        self.stage = path / 'source'
        self.playwright = str(playwright.resolve())
        self.node = shutil.which('node')
        self.pause = False
        # The first preflight stopped before position 1. Round its 0.408 s up,
        # and conservatively include the full intervening wall time in this window.
        self.elapsed = max(1, time.time() - 1797383002)
        self.child = None
        self.durations = {'T': [], 'H': []}

    def used(self):
        return self.elapsed + (clock() - self.start)

    def deadline(self, *_):
        if self.child and self.child.returncode is None:
            try:
                os.killpg(self.child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        raise TimeoutError('K11')

    def competition(self, *_):
        self.pause = True

    def stage_files(self):
        require(git('rev-parse', 'v65^{}') == self.plan['version'])
        require(git('rev-parse', 'v65:app') == self.plan['app'])
        require(git('status','--porcelain','--','pm/issue-18c') == '')
        require(sp.check_output([self.node, '--version']).decode().strip() == self.plan['node'])
        self.stage.mkdir()
        for rev, paths in [(self.plan['version'], ['app']), (self.plan['bench'], self.plan['benchFiles'])]:
            with sp.Popen(['git','archive',rev,'--',*paths], cwd=ROOT, stdout=sp.PIPE) as archive:
                sp.run(['tar','-xf','-'], cwd=self.stage, stdin=archive.stdout, check=True)
                require(archive.wait() == 0)
        shutil.copytree(HERE, self.stage / 'pm/issue-18c', ignore=shutil.ignore_patterns('__pycache__'))
        self.verify()
        save(self.out/'environment.json', dict(head=git('rev-parse','HEAD'), node=self.plan['node'],
             python=platform.python_version(), host=platform.platform(), manifest=self.digest))

    def verify(self):
        require(sha((self.stage/'pm/issue-18c/manifest.json').read_bytes()) == self.digest)
        for file, value in self.plan['hashes'].items():
            require(sha((self.stage/file).read_bytes()) == value)

    def execute(self, label, args, seed=18, arm='C', group='T', position=None):
        directory = self.out / label
        directory.mkdir()
        env = dict(self.plan['env'], ARM=arm, SET=group, APP=str(self.stage/'app'))
        if label == 'client':
            env.update({key:os.environ[key] for key in ('PATH','HOME','TMPDIR') if key in os.environ})
        cmd = ['nice','-n','15',self.node,'--random-seed='+str(seed),*args]
        save(directory/'start.json', dict(position=position, manifest=self.digest, cmd=cmd, seed=seed, arm=arm, group=group))
        status = {'status':'INCOMPLETE'}
        stdout, stderr = directory/'stdout', directory/'stderr'
        start = clock()
        try:
            with stdout.open('xb') as out, stderr.open('xb') as err:
                self.child = sp.Popen(cmd, cwd=self.stage, env=env, stdout=out, stderr=err, start_new_session=True)
                status['code'] = self.child.wait()
            status['wall'] = clock()-start
            raw = stdout.read_bytes()
            status.update(stdout=sha(raw), stderr=sha(stderr.read_bytes()))
            require(status['code'] == 0)
            if position:
                status.update(validate(raw,seed,arm,group))
            status['status'] = 'OK'
        except (ValueError, KeyError, TypeError, IndexError) as error:
            status['error'] = type(error).__name__
        finally:
            if 'stdout' not in status:
                for file in (stdout, stderr):
                    if file.exists():
                        status[file.name] = sha(file.read_bytes())
            save(directory/'status.json',status)
        return status['status'] == 'OK'

    def compare_prefix(self, triple):
        # Check events and cumulative RNG calls only up to the first successful suppression.
        rows = {}
        for pos, _, _, _, arm in triple:
            if arm != 'A':
                rows[arm] = json.loads((self.out/str(pos).zfill(3)/'stdout').read_bytes())['trace']['events']
        for i, current in enumerate(rows['C']):
            base = rows['B'][i]
            if current['type'] == 'published':
                current.pop('debit')
                base.pop('debit')
            if current.get('prevent'):
                require(current['exhausted'] and current['draw'] < .5)
                current['prevent'] = False
                require(current == base)
                return
            require(current == base)
        require(len(rows['B']) == len(rows['C']))

    def checkpoint(self, state):
        record = dict(manifest=self.digest, state=state, used=self.used(), at=clock(), wall=time.time(),
                      next=self.index, durations=self.durations)
        tmp = self.out/'checkpoint.tmp'
        save(tmp, record)
        tmp.replace(self.out/'checkpoint.json')

    def forecast(self):
        estimate = self.used()
        for group, n in [('T',96),('H',60)]:
            times = self.durations[group] or self.durations['T']
            estimate += sum(times)/len(times)*(n-len(self.durations[group]))
        print(dict(completed=self.index, seconds=self.used(), forecast=estimate), flush=True)
        return estimate

    def archive(self, state):
        # The primary archive is an uncompressed directory. No second copy of the large traces.
        folders = []
        for folder in sorted(self.out.iterdir()):
            if not folder.is_dir() or folder == self.stage:
                continue
            result = json.loads((folder/'status.json').read_bytes())
            for key in ('stdout','stderr'):
                require(result[key] == sha((folder/key).read_bytes()))
            folders.append([folder.name,sha((folder/'start.json').read_bytes()),sha((folder/'status.json').read_bytes())])
        save(self.out/'index.json',dict(manifest=self.digest,state=state,files=folders,
             skipped=self.plan['positions'][self.index:],environment=sha((self.out/'environment.json').read_bytes())))
        save(self.out/'seal.json',dict(index=sha((self.out/'index.json').read_bytes()),seconds=self.used()))

    def run(self, resume):
        self.start = self.entered
        self.index = 0
        if resume:
            prev = json.loads((self.out/'checkpoint.json').read_bytes())
            require(prev['state']=='PAUSE' and prev['manifest']==self.digest and time.time() >= prev['wall'])
            self.elapsed, self.durations, self.index = prev['used'], prev['durations'], prev['next']
        else:
            self.out.mkdir()
        require(self.elapsed < 1200)
        signal.signal(signal.SIGALRM,self.deadline)
        signal.signal(signal.SIGUSR1,self.competition)
        require(self.used() < 1200)
        signal.setitimer(signal.ITIMER_REAL,max(.000001,1200-self.used()))
        state = 'INCOMPLETE'
        try:
            self.checkpoint('RUNNING')
            if resume:
                with (self.out/'pauses.jsonl').open('a') as f:
                    print(json.dumps(dict(seconds=time.time()-prev['wall'],spent=self.elapsed,next=self.index)),file=f)
                self.verify()
            else:
                self.stage_files()
                for label, args in self.plan['controls'].items():
                    if not self.execute(label,args):
                        self.archive(state)
                        return
                client = self.execute('client', [self.plan['client'][0],self.playwright])
                print('K10 OK, client',client,flush=True)
            plan = self.plan['positions']
            while self.index < len(plan):
                if self.used() > 1170 or (self.out/'STOP').exists():
                    break
                if self.pause or (self.out/'PAUSE').exists():
                    state = 'PAUSE'
                    return
                start = clock()
                group = plan[self.index][2]
                for pos,block,group,seed,arm in plan[self.index:self.index+3]:
                    ok = self.execute(str(pos).zfill(3),self.plan['args'],seed,arm,group,pos)
                    self.index += 1
                    if not ok:
                        self.archive(state)
                        return
                try:
                    self.compare_prefix(plan[self.index-3:self.index])
                except (ValueError, KeyError, IndexError):
                    save(self.out/'divergence.json', dict(seed=seed))
                    self.archive(state)
                    return
                self.durations[group].append(clock()-start)
                self.checkpoint('RUNNING')
                if len(self.durations[group]) == 3 or self.index % 36 == 0:
                    if self.forecast() > 1200:
                        break
            result = 'COMPLETE' if self.index == 468 else 'INCOMPLETE'
            self.archive(result)
            state = result
        except TimeoutError:
            state = 'TIMEOUT'
        finally:
            signal.setitimer(signal.ITIMER_REAL,0)
            if (self.out/'checkpoint.tmp').exists():
                (self.out/'checkpoint.tmp').unlink()
            self.checkpoint(state)
            print(state,self.index,self.used(),flush=True)
        return state


if __name__ == '__main__':
    os.umask(0o077)
    _, mode, digest, playwright = sys.argv
    require(mode in ('--approved','--resume'))
    out = Path(git('rev-parse','--path-format=absolute','--git-common-dir'))/'codex-project-team/evidence/issue-18c-r1'
    session = Session(out,digest,Path(playwright))
    sys.exit(0 if session.run(mode=='--resume')=='COMPLETE' else 1)
