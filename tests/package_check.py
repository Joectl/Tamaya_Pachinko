"""Verify the archives and exercise the shipped Windows server entirely on loopback."""
import contextlib, hashlib, json, socket, subprocess, tempfile, time
from decimal import Decimal
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT.parent/'output'/'Pachinko'
import sys
if '--versioned' in sys.argv: OUT=OUT/'1.9.1'
NODE='5c976096e04e5c2c1f091938926234cc9fbebfe9787ddd149351b3b0ecc707b5'

def checksum(f):
    with f.open('rb') as src:
        return hashlib.file_digest(src,'sha256').hexdigest()

@contextlib.contextmanager
def server(folder):
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    address=f'http://127.0.0.1:{port}/'
    proc=subprocess.Popen([str(folder/'runtime/node.exe'),'server/start.mjs','--port',str(port)],
                           cwd=folder,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                           creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    try:
        for _ in range(120):
            if proc.poll() is not None:
                raise RuntimeError('Server failed '+proc.stderr.read().decode(errors='replace')[:600])
            try:
                with urlopen(address+'api/pool',timeout=.5) as r:
                    if r.status==200:break
            except OSError:
                time.sleep(.08)
        else: raise RuntimeError('Local server did not start')
        yield address
    finally:
        if proc.poll() is None:proc.terminate()
        proc.communicate(timeout=10)

def send(address,**kw):
    data=json.dumps(dict(v=10,**kw)).encode() if kw else None
    req=Request(address+'api/pool',data=data,
        headers={'Content-Type':'text/plain;charset=utf-8','Origin':'https://tamaya.invalid'})
    with urlopen(req,timeout=6) as res:
        assert res.headers['Access-Control-Allow-Origin']=='https://tamaya.invalid'
        assert res.headers['Cache-Control']=='no-store'
        result=json.load(res,parse_float=Decimal)
        assert result['v']==10
        return result

def check_server(folder):
    assert checksum(folder/'runtime/node.exe')==NODE
    assert (folder/'Start-Server.cmd').read_bytes().endswith(b'\r\n')
    with server(folder) as url:
        for path in (folder/'web').rglob('*'):
            if path.is_file():
                key=path.relative_to(folder/'web').as_posix()
                with urlopen(url+('' if key=='index.html' else key),timeout=5) as req:
                    assert req.read()==path.read_bytes(),key
        for key in ['hall','hall-display.mjs','hall-display.css','favicon.svg']:
            with urlopen(url+key,timeout=5) as req:
                assert req.read()==(folder/'pool-service/public'/('hall.html' if key=='hall' else key)).read_bytes()
        initial=send(url)
        assert len(initial['rates'])==4 and initial['rates'][0]==dict(jp=195,upgrade=725,ex=1080,small=9080,medium=8920)
        start=initial['pool']
        assert [start['version'],start['jp'],start['ex']]==[0,1000,5000]
        from urllib.error import HTTPError
        from http.cookiejar import CookieJar
        from urllib.request import build_opener, HTTPCookieProcessor
        import secrets
        def account(url,client,**data):
            req=Request(url+'api/player',data=json.dumps(data).encode(),headers={'Content-Type':'application/json','Origin':url.rstrip('/')})
            with client.open(req,timeout=8) as result:
                return json.load(result)
        try:
            send(url,action='open')
            raise AssertionError('Old anonymous seats must be rejected')
        except HTTPError as ex:
            assert ex.code==401
        client=build_opener(HTTPCookieProcessor(CookieJar()))
        profile=dict(username=secrets.token_hex(6),password=secrets.token_hex(8))
        assert account(url,client,action='register',**profile)['ok']
        assert account(url,client,action='info')['player']==profile['username']
        assert account(url,client,action='logout')['ok']
    assert (folder/'tamaya.sqlite').exists()
    with server(folder) as url:
        assert send(url)['pool']==start
        assert account(url,client,action='login',**profile)['ok']
        assert account(url,client,action='info')['player']==profile['username']
        print('Server ZIP passed. Protected accounts persisted across restart.',flush=True)

def main():
    entries=(OUT/'SHA256SUMS.txt').read_text('ascii').splitlines()
    assert len(entries)==4
    for line in entries:
        h,name=line.split('  ')
        assert Path(name).name==name
        assert checksum(OUT/name)==h
    for file in ['TamayaPachinko-Windows.zip','TamayaServer-Windows.zip','Tamaya-Source.zip']:
        with ZipFile(OUT/file) as z:
            assert z.testzip() is None
            for name in z.namelist():
                assert '..' not in Path(name).parts and not Path(name).is_absolute() and not Path(name).drive
    with ZipFile(OUT/'TamayaPachinko-Windows.zip') as z:
        assert z.read('TamayaPachinko.exe')==(OUT/'TamayaPachinko.exe').read_bytes()
        assert z.read('How-to-play.txt')==(OUT/'How-to-play.txt').read_bytes()
        assert z.read('Balance.txt')==(OUT/'Balance.txt').read_bytes()
        if (ROOT/'build/checks/dragon-start.png').exists():
            assert z.read('Crimson-START.png')==(OUT/'Crimson-START.png').read_bytes()
        assert all(s in z.read('How-to-play.txt') for s in [b'1.95%',b'7.25%',b'10.80%',b'0.783%'])
        assert b'pause the rush countdown' in z.read('How-to-play.txt')
        assert b'999' in z.read('How-to-play.txt') and all(x in z.read('How-to-play.txt') for x in [b'000',b'007',b'405'])
        assert all(s in z.read('How-to-play.txt') for s in [b'1.9.1',b'20.37%',b'19.02%',b'776',b'778'])
        assert len([s for s in z.namelist() if s.startswith('Notices/')])==5
        print('Player ZIP passed. Matching x64 executable, instructions and five license notices.',flush=True)
    tmp=ROOT/'build/checks'
    tmp.mkdir(exist_ok=True,parents=True)
    assert tmp.resolve().is_relative_to(ROOT.resolve())
    with tempfile.TemporaryDirectory(dir=tmp,prefix='Extracted release ') as dest:
        dest=Path(dest).resolve()
        assert dest.is_relative_to(tmp.resolve())
        with ZipFile(OUT/'TamayaServer-Windows.zip') as z:
            z.extractall(dest/'Game server')
        check_server(dest/'Game server')
        with ZipFile(OUT/'Tamaya-Source.zip') as z:
            assert json.loads(z.read('pool-service/.openai/hosting.json'))=={'d1':'DB','r2':None}
            assert not any('originals/sound' in k or '__pycache__' in k for k in z.namelist())
            z.extractall(dest/'Source')
        for item in (ROOT/'web').rglob('*'):
            if item.is_file():assert item.read_bytes()==(dest/'Source'/item.relative_to(ROOT)).read_bytes()
        result=subprocess.run([str(dest/'Game server/runtime/node.exe'),'--test','tests/game.test.mjs',
                           'tests/admin.test.mjs','tests/match.test.mjs','tests/rooms.test.mjs','tests/mechanics.test.mjs','tests/pots.test.mjs','tests/qualifiers.test.mjs',
                           'tests/balance.test.mjs','tests/timing.test.mjs','tests/reels.test.mjs',
                           'tests/motion.test.mjs','tests/rush_pause.test.mjs'],cwd=dest/'Source',timeout=75,capture_output=True)
        if result.returncode:
            raise RuntimeError((result.stdout+result.stderr).decode('utf-8',errors='replace')[-2800:])
        print('Source ZIP passed. Assets identical. Simulation, jackpot and published payout comparisons passed from an extracted copy.',flush=True)
    print('All package checks passed.',flush=True)

if __name__=='__main__':main()

