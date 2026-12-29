"""Make one ephemeral data connection between two independent game clients."""
from visuals import serve,browser,watch,sync_playwright
import secrets
def main():
    with serve() as url, sync_playwright() as pw:
        b=browser(pw)
        pages=[watch(b.new_page(),[]) for i in range(2)]
        prefix='tamaya-test-'+secrets.token_hex(8)
        try:
            for i,page in enumerate(pages):
                page.goto(url+'machines.mjs')
                page.add_script_tag(url=url+'vendor/peerjs.min.js')
                page.evaluate("""id=>{
                window.results=[];window.peer=new Peer(id,{debug:1});
                peer.on('error',e=>results.push('error '+e.type+' '+e.message));
                peer.on('open',()=>results.push('ready'));
                peer.on('connection',c=>{c.on('data',d=>{results.push(d); c.send('echo')})})
                }""",prefix+'-'+str(i))
            for page in pages:
                page.wait_for_function('results.length>0',timeout=21000)
                print(page.evaluate('results'))
            pages[1].evaluate("""id=>{window.conn=peer.connect(id,{reliable:true,serialization:'json'});
              conn.on('open',()=>conn.send('live test'));
              conn.on('error',e=>results.push('conn error '+e.message));
              conn.on('data',d=>results.push(d));}""",prefix+'-0')
            pages[1].wait_for_function('results.length>1',timeout=18000)
            for page in pages:print(page.evaluate('results'))
            assert pages[1].evaluate("results.includes('echo')")
            print("Public signaling and data channel passed")
        finally:
            for p in pages:p.evaluate("window.peer?.destroy()")
            b.close()
if __name__=='__main__':main()

