"""Run the packaged executable against its own embedded, hidden WebView2 check."""
from pathlib import Path
import subprocess,struct,sys
base=Path(__file__).resolve().parents[1]
binary=base.parent/'output'/'Pachinko'/'TamayaPachinko.exe'
if '--staged' in sys.argv:binary=base/'build'/'stage'/'TamayaPachinko.exe'
if '--versioned' in sys.argv:binary=binary.parent/'1.7.0'/binary.name
if '--account' in sys.argv:binary=base/'build'/'account-win'/'TamayaPachinko.exe'
dst=base/'build'/'checks'
dst.mkdir(exist_ok=True,parents=True)
result=subprocess.run([str(binary),'--smoke'],cwd=dst,capture_output=True,timeout=48)
print('Exit',result.returncode,'PNG length',len(result.stdout))
if result.stderr:print(result.stderr.decode(errors='replace')[:300])
image=result.stdout
if image.startswith(b'\x89PNG\r\n\x1a\n'):
    print('Captured preview dimensions',struct.unpack('>II',image[16:24]))
    (dst/'windows-login.png').write_bytes(image)
else:
    raise SystemExit('No valid WebView2 preview returned')
assert result.returncode==0
print('Windows login visible. Cabinet controls are inert and no game has started.')

