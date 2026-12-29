"""Confirm cross-origin loopback pool reads inside the packaged WebView2 client."""
import subprocess,json,struct,sys
from urllib.request import urlopen,Request
from visuals import ROOT,ART
from net_game import pool_server

binary=ROOT.parent/'output'/'Pachinko'/'TamayaPachinko.exe'
if '--staged' in sys.argv:binary=ROOT/'build'/'stage'/'TamayaPachinko.exe'
dst=ART/'service-check'
dst.mkdir(exist_ok=True)
def serve_test():
    with pool_server() as url:
        endpoint=url+'api/pool'
        def send(x):
            with urlopen(Request(endpoint,data=json.dumps(dict(v=10,**x)).encode(),headers={'Content-Type':'text/plain'}),timeout=5) as rsp:
                return json.load(rsp)
        seat=send(dict(action='open'))
        state=send(dict(action='play',seq=1,token=seat['token'],outcomes='M'*12+'HHH'))
        assert state['pool']['jp']==1000.60 and state['pool']['ex']==5003.00
        result=subprocess.run([str(binary),'--smoke','--server',endpoint],cwd=dst,capture_output=True,timeout=48)
        print('Native exit',result.returncode,'length',len(result.stdout))
        if result.stdout.startswith(b'\x89PNG'):
            (ART/'windows-service.png').write_bytes(result.stdout)
        assert result.returncode==0,('Check local network permission' if result.returncode==31 else 'Startup or controls failed')
        pool=json.load(urlopen(endpoint,timeout=5))['pool']
        assert pool==state['pool'],'A test result leaked to the server'
        print('Live native meters, test-only EXJP, seat isolation and service state passed.')
if __name__=='__main__':serve_test()

