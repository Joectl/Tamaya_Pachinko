"""Make a portable release using only approved source trees and the signed Node binary."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
import hashlib, shutil, subprocess

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT.parent / 'output' / 'Pachinko'
import sys
if '--versioned' in sys.argv: OUT = OUT / '1.9.1'
BUILD = ROOT / 'build'
CHECKS = BUILD / 'checks'
WORKER = ROOT / 'pool-service'
GAME = OUT / 'TamayaPachinko.exe'
PLAYER = OUT / 'TamayaPachinko-Windows.zip'
SERVER = OUT / 'TamayaServer-Windows.zip'
SOURCES = OUT / 'Tamaya-Source.zip'
NODE_HASH = '5c976096e04e5c2c1f091938926234cc9fbebfe9787ddd149351b3b0ecc707b5'
LICENSE_HASH = '5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace'
SCHEMA = 'pool-service/drizzle/0000_icy_franklin_richards.sql'
GUIDES = ['How-to-play.txt','Server-guide.txt','Balance.txt']
ALLOWED_WEB = {'.svg','.mjs','.js','.css','.webp','.ogg','.woff2','.txt','.html'}

def digest(f):
    with f.open('rb') as src:
        return hashlib.file_digest(src,'sha256').hexdigest()

def crlf(f):
    return (f.read_text(encoding='utf-8').replace('\n','\r\n').rstrip()+'\r\n').encode('utf-8')

def add(z,f,name=None):
    name = name or f.relative_to(ROOT).as_posix()
    if not f.is_file() or f.is_symlink() or '..' in Path(name).parts:
        raise ValueError(f'Unsafe or missing release file {f.name}')
    compression = ZIP_STORED if f.suffix in ('.ogg','.webp','.png','.woff2') else ZIP_DEFLATED
    z.write(f,name,compress_type=compression,compresslevel=6)

def web_files():
    for f in sorted((ROOT/'web').rglob('*')):
        if f.is_file():
            if f.suffix not in ALLOWED_WEB or f.name.startswith('.') or not f.resolve().is_relative_to(ROOT/'web'):
                raise ValueError(f'Unexpected web asset {f.name}')
            yield f

def verify(f):
    with ZipFile(f) as z:
        names=z.namelist()
        assert len(names)==len(set(names))
        assert z.testzip() is None
        assert all(not Path(x).is_absolute() and '..' not in Path(x).parts for x in names)
        assert all(not {'.git','node_modules','.sites-runtime','.wrangler','__pycache__','smoke-profile'} & set(Path(x).parts) for x in names)
        assert not any(x.endswith(('.dat','.pem','.sqlite','.pfx','.env','.pyc','.log')) for x in names)
        print(f.name,len(names),'files',f.stat().st_size,'bytes',flush=True)

def main():
    OUT.mkdir(exist_ok=True,parents=True)
    path=shutil.which('node.exe')
    if path is None:
        raise RuntimeError('Packaging the optional server needs the official Windows x64 Node 24.20.0 runtime.')
    node=Path(path).resolve()
    license=BUILD/'Node-LICENSE.txt'
    if digest(node)!=NODE_HASH or digest(license)!=LICENSE_HASH:
        raise RuntimeError('Check the Node 24.20.0 Windows x64 runtime and corresponding license before distributing.')
    assert subprocess.check_output([str(node),'--version']).strip()==b'v24.20.0'
    assert (ROOT/'web/progressive.mjs').read_bytes()==(WORKER/'lib/progressive.mjs').read_bytes()
    exe=GAME.read_bytes()
    assert exe[:2]==b'MZ'
    assets=list(web_files())
    for f in assets:
        if f.read_bytes() not in exe:
            raise RuntimeError('Rebuild the game before release. Stale or missing resource '+f.name)
    for name in GUIDES:
        (OUT/name).write_bytes(crlf(ROOT/'docs'/name))
    previews=[('live-1','Preview'),('dragon-start','Crimson-START'),('strategy','Strategy'),('reserve-full-2','Spin-reserve'),('crimson-paytable','JP-Chance'),
              ('dragon-brake','Crimson-regular-brake'),('dragon-rush','Crimson-rush'),('dragon-rush-paused','Crimson-rush-paused'),('rush-chain-exjp','Crimson-rush-EXJP'),('rush-debug','Crimson-rush-debug'),('rush-bonus-full','Crimson-paused-full'),('dragon-rush-pair','Crimson-rush-START'),('dragon-rush-full','Crimson-rush-full'),('dragon-brake-jp-zero','Crimson-JP-zero'),
              ('crimson-third-JP','Crimson-JP-brake'),('crimson-999','Crimson-upgrade'),('crimson-sum','Crimson-sum'),
              ('crimson-007','Crimson-007'),('crimson-000','Crimson-000'),('crimson-regular-776','Crimson-regular-776'),('crimson-776','Crimson-776'),('crimson-778','Crimson-778'),('crimson-third-EXJP','Crimson-third-reel'),
              ('crimson-ex-key','Crimson-EXJP'),('crimson-number','Crimson-number'),('tide-landing','Koi-Current'),('koi-pays-25','Koi-25'),
              ('tide-win','EXJP'),('debug','Debug'),('online_match','Online-match')]
    for key,name in previews:
        src=CHECKS/(key+'.png')
        if src.exists():
            shutil.copyfile(src,OUT/(name+'.png'))
    with ZipFile(PLAYER,'w',ZIP_DEFLATED) as z:
        add(z,GAME,GAME.name)
        add(z,OUT/GUIDES[0],GUIDES[0])
        add(z,OUT/'Balance.txt','Balance.txt')
        if (CHECKS/'dragon-start.png').exists():
            add(z,CHECKS/'dragon-start.png','Crimson-START.png')
        for f in sorted((ROOT/'web/vendor').glob('*-LICENSE.txt')):
            add(z,f,'Notices/'+f.name)
    verify(PLAYER)
    with ZipFile(SERVER,'w',ZIP_DEFLATED) as z:
        z.writestr('Start-Server.cmd',crlf(ROOT/'server/Start-Server.cmd'))
        for name in GUIDES:
            add(z,OUT/name,name)
        add(z,node,'runtime/node.exe')
        add(z,license,'runtime/LICENSE.txt')
        for f in assets:
            add(z,f)
        for f in sorted((ROOT/'server').glob('*.mjs')):
            add(z,f)
        for sql in sorted((WORKER/'drizzle').glob('*.sql')):
            add(z,sql)
        for key in ['lib/progressive.mjs','lib/service.mjs','lib/auth.mjs','lib/player.mjs','lib/rooms.mjs','public/hall.html',
                    'public/hall-display.mjs','public/hall-display.css','public/favicon.svg']:
            add(z,WORKER/key)
    verify(SERVER)
    # The hosted starter has some epoch-dated assets. ZIP starts in 1980.
    with ZipFile(SOURCES,'w',ZIP_DEFLATED,strict_timestamps=False) as z:
        for name in ['Build.ps1','README.md','Art-and-sound.md','.dockerignore','.gitignore']:
            add(z,ROOT/name)
        for f in assets:
            add(z,f)
        for pat in ['native/*.ico','native/*.rc','native/*.manifest','native/*.cpp',
                    'server/*.mjs','server/Start-Server.cmd','server/Dockerfile','docs/*.txt',
                    'tests/*.py','tests/*.mjs','tools/*.py','tools/*.mjs','tools/*.cjs',
                    'tools/worker-files.txt','originals/*.png']:
            for f in sorted(ROOT.glob(pat)):
                add(z,f)
        for name in (ROOT/'tools/worker-files.txt').read_text('utf-8').splitlines():
            if name=='.openai/hosting.json':
                z.writestr('pool-service/'+name,'{"d1":"DB","r2":null}\n')
            elif name:
                f=WORKER/name
                if not f.resolve().is_relative_to(WORKER):raise ValueError(name)
                if name=='.npmrc' and b'auth' in f.read_bytes().lower():raise ValueError('Personal npm configuration')
                add(z,f)
        add(z,license,'build/Node-LICENSE.txt')
        for name in ('sweep.json','check-a.json','check-b.json','nearby.json','leaders.json',
                     'nearby-config.json','leaders-config.json',
                     'confirm.json','confirm-config.json','rush-comparison.json','rolling.json','rolling-baseline.json','slide-example.json'):
            add(z,BUILD/name)
    verify(SOURCES)
    manifest=''.join(digest(f)+'  '+f.name+'\n' for f in [GAME,PLAYER,SERVER,SOURCES])
    (OUT/'SHA256SUMS.txt').write_text(manifest,encoding='ascii')
    print('Release verified',OUT,flush=True)

if __name__=='__main__':
    main()

