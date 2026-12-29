"""Isolated PeerJS pool, concurrent machines, live payouts and host change."""
import secrets
from visuals import browser,watch,sync_playwright,serve
from screens import ready,shot

def pool(page):
    return page.evaluate("JSON.parse(localStorage.getItem('tamaya.hall-cache.v2')||'{}').pool")
def count(p):
    return (p or {}).get('misses',0)+(p or {}).get('hits',0)
def agree(pages,low):
    for a in pages:
        for _ in range(100):
            if count(pool(a))>low and a.locator('#poolLight.on').count():break
            a.wait_for_timeout(350)
        assert count(pool(a))>low
    for _ in range(25):
        values=[pool(pg) for pg in pages]
        if all(val==values[0] for val in values):
            for pg in pages:
                for meter,key in [('jp','jp'),('exjp','ex')]:
                    assert float(pg.locator('#'+meter).text_content().replace(',',''))==values[0][key]
            return values[0]
        pages[0].wait_for_timeout(150)
    raise AssertionError(values)
def settled(page):
    # A paired reel or a JP upgrade may continue well after the last launch.
    # Wait for both physical play and acknowledged receipts before comparing
    # the public counters to an isolated F3 draw.
    page.wait_for_function("""()=>{
        const s=JSON.parse(localStorage.getItem('tamaya.cabinets.2')||'null');
        if(!s?.account||s.account.pending||s.account.size||s.account.progress)return false;
        const board=s.cabinets[s.index];
        return board.shots>0&&!board.balls.length&&!board.spin&&!board.queue
            &&document.querySelector('#award').hidden
            &&document.querySelector('#auto').getAttribute('aria-checked')==='false';
    }""",timeout=95000)
    return page.evaluate("JSON.parse(localStorage.getItem('tamaya.cabinets.2')).cabinets.reduce((n,s)=>n+s.shots,0)")
def main():
    errors=[]
    with serve() as url,sync_playwright() as pw:
        url+='?hall=tamaya-check-'+secrets.token_hex(8)
        b=browser(pw)
        def new():
            page=watch(b.new_page(viewport={'width':1440,'height':810}),errors)
            ready(page,url)
            page.locator('#poolLight.on').wait_for(timeout=35000)
            return page
        p=new()
        print('First seat connected.',flush=True)
        q=new()
        q.keyboard.press('3')
        r=new()
        r.keyboard.press('4')
        print('Three machines in separate profiles joined.',flush=True)
        p.locator('#auto').click();q.locator('#auto').click()
        p.wait_for_timeout(4600)
        shot(p,'community')
        p.wait_for_timeout(8150)
        p.locator('#auto').click();q.locator('#auto').click()
        initial_q=settled(q)
        settled_count=settled(p)+initial_q
        assert settled_count>30
        state=agree([p,q,r],settled_count-1)
        assert count(state)==settled_count,(state,settled_count)
        print('Converged:',state,flush=True)
        assert state['misses'] and state['hits']
        r.keyboard.press('F3')
        r.locator('#dgEXJP').click()
        r.wait_for_timeout(2300)
        assert r.locator('#poolLight.test').count()==1
        r.locator('#dgRestore').click()
        r.keyboard.press('F3')
        after_debug=agree([p,q,r],settled_count-1)
        assert after_debug==state,(state,after_debug)
        print('No test balls leaked to the hall.',flush=True)
        p.close()
        print('Owner closed. Testing new owner.',flush=True)
        q.locator('#auto').click()
        q.wait_for_timeout(7000)
        q.locator('#auto').click()
        after_count=settled(q)+settled_count-initial_q
        assert after_count>count(state)+5
        after=agree([q,r],after_count-1)
        assert count(after)==after_count,(after,after_count)
        s=new()
        afterJoin=agree([q,r,s],count(state)+5)
        print('Handover and new player verified:',afterJoin,flush=True)
        assert count(afterJoin)>=count(after)
        assert not errors,errors
        b.close()
if __name__=='__main__':main()

