"""Use two Windows profiles to confirm the default public connection, read-only."""
import concurrent.futures,subprocess,struct
from pathlib import Path
from tempfile import mkdtemp
base=Path(__file__).resolve().parents[1]
game=base.parent/'output'/'Pachinko'/'TamayaPachinko.exe'
dst=base/'build'/'checks'
dst.mkdir(exist_ok=True,parents=True)
def run(n):
    folder=mkdtemp(prefix='online-'+str(n)+'-',dir=dst)
    r=subprocess.run([str(game),'--smoke','--check-live'],cwd=folder,timeout=51,capture_output=True)
    if r.stdout.startswith(b'\x89PNG'):
        (dst/('live-'+str(n)+'.png')).write_bytes(r.stdout)
        print('Native seat',n,'preview',struct.unpack('>II',r.stdout[16:24]),'code',r.returncode,flush=True)
    else:print('Native seat',n,'No preview. Code',r.returncode,flush=True)
    assert r.returncode==0
with concurrent.futures.ThreadPoolExecutor(2) as ex:
    list(ex.map(run,(1,2)))
print('Both Windows sessions contacted the default live service, verified controls and exited.')

