"""Check actual embedded WebView2 PeerJS against an isolated live hall."""
from visuals import ROOT,ART,serve,watch,browser,sync_playwright
from screens import ready
from community import pool,count
import subprocess,secrets
def run():
    game=ROOT.parent/'output'/'Pachinko'/'TamayaPachinko.exe'
    suffix=secrets.token_hex(8)
    dst=ART/('hall-'+suffix)
    dst.mkdir()
    with serve() as url,sync_playwright() as pw:
        b=browser(pw)
        errors=[]
        p=watch(b.new_page(viewport={'width':1280,'height':720}),errors)
        ready(p,url+'?hall=tamaya-check-'+suffix)
        p.locator('#poolLight.on').wait_for(timeout=30000)
        p.locator('#auto').click()
        p.wait_for_timeout(8400)
        p.locator('#auto').click()
        p.keyboard.press('F3')
        p.wait_for_timeout(450)
        shots=int(p.locator('#metrics b').nth(2).text_content())
        for _ in range(80):
            if count(pool(p))==shots:break
            p.wait_for_timeout(500)
        p.keyboard.press('F3')
        before=pool(p)
        assert count(before)==shots and shots>6,(before,shots)
        print('Temporary hall before native connection',before,flush=True)
        res=subprocess.run([str(game),'--smoke','--check-hall',suffix],cwd=dst,capture_output=True,timeout=45)
        print('WebView2 code',res.returncode,'bytes',len(res.stdout))
        if res.stdout.startswith(b'\x89PNG'):(ART/'windows-hall.png').write_bytes(res.stdout)
        assert res.returncode==0
        after=pool(p)
        print('Community pool after native isolated test',after)
        assert before==after
        assert not errors,errors
        b.close()
if __name__=='__main__':run()

