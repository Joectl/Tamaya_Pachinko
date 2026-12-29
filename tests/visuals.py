"""Render project-owned UI through headless Chromium for deterministic regression screens."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import sys, threading, contextlib, os, subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
ART=ROOT/'build'/'checks'
ART.mkdir(exist_ok=True,parents=True)
@contextlib.contextmanager
def pool_server():
    proc=subprocess.Popen(['node',str(ROOT/'tests'/'test-server.mjs')],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    try:
        url=proc.stdout.readline().strip()
        assert url.startswith('http://127.0.0.1:'),url
        yield url
    finally:
        if proc.poll() is None:proc.terminate()
        proc.wait(timeout=8)
class LocalAssetServer(ThreadingHTTPServer):
    # Chromium fetches module imports, art and fonts concurrently. Leave
    # enough pending requests for fresh profiles opening the cabinet on Windows.
    request_queue_size=96
class QuietServer(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
@contextlib.contextmanager
def serve():
    srv=LocalAssetServer(('127.0.0.1',0),partial(QuietServer,directory=ROOT/'web'))
    thread=threading.Thread(target=srv.serve_forever,daemon=True)
    thread.start()
    try:yield 'http://127.0.0.1:%d/' % srv.server_port
    finally:
        srv.shutdown()
        srv.server_close()
def browser(pw):
    chrome=next((p for p in [Path(os.environ.get('PROGRAMFILES', 'C:/Program Files'))/'Google/Chrome/Application/chrome.exe',
        Path(os.environ.get('PROGRAMFILES(X86)', 'C:/Program Files (x86)'))/'Microsoft/Edge/Application/msedge.exe'] if p.is_file()),None)
    return pw.chromium.launch(executable_path=chrome, headless=True)
def watch(page, errors):
    page.on('pageerror',lambda ex:(print('JS ERROR:',ex),errors.append(str(ex))))
    page.on('console',lambda msg:print(msg.type, msg.text) if msg.type in ['error','warning'] else None)
    return page
def check_boards():
    with serve() as url, sync_playwright() as pw:
        b=browser(pw); errors=[]
        page=watch(b.new_page(viewport={'width':900,'height':900}),errors)
        page.goto(url+'machines.mjs')
        page.set_content("""<html><head><style>
        @font-face{font-family:Barlow;src:url(/vendor/barlow-800.woff2);font-weight:800}
        @font-face{font-family:Barlow;src:url(/vendor/barlow-700.woff2);font-weight:700}
        @font-face{font-family:'DM Sans';src:url(/vendor/dm-sans.woff2);font-weight:100 900}
        *{margin:0}div{width:900px;height:900px;background:#000;position:relative}
        canvas{position:absolute;inset:0;width:100%;height:100%}</style></head>
        <body><div><canvas></canvas><canvas></canvas><canvas></canvas></div></body></html>""")
        page.evaluate("""async ()=>{
          await Promise.all([document.fonts.load('800 110px Barlow'),document.fonts.load('700 22px Barlow'),document.fonts.load('700 23px "DM Sans"')])
          const {Renderer,loadArt}=await import('/renderer.mjs');
          const {Simulation}=await import('/sim.mjs');
          const r=new Renderer(document.querySelector('div'), await loadArt());
          window.show=(i,tick=0,power=70)=>{
            let s=new Simulation(i,625450);
            r.prepare(s.board);
            s.event=(k,d)=>{r.t=s.time;r.event(k,d)};
            while(s.tick<tick){if(s.ready)s.fire(power);s.step()}
            r.draw(s,s.time);
          }
        }""")
        for i in range(4):
            page.evaluate('(i)=>window.show(i)',i)
            page.screenshot(path=ART/('board%d.png'%i))
            page.evaluate('(i)=>window.show(i,1364,57)',i)
            page.screenshot(path=ART/('playing%d.png'%i))
        b.close()
        assert not errors,errors
        print('Four board renders passed.')
if __name__=='__main__':check_boards()

