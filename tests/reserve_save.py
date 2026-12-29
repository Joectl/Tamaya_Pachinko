"""Use ordinary Koi catches to exercise the spin reserve across a switch and a restart."""
from visuals import pool_server, browser, watch, sync_playwright
from screens import ready, shot
import json
from urllib.request import urlopen

def main():
    errors=[]
    with pool_server() as url, sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1440,'height':810}),errors)
        # Begin from a known launch sequence. There are no preloaded
        # catches or spins. Shot 20 queues two turns with gold in motion.
        p.goto(url+'hall')
        p.evaluate("""async ()=>{
            const {Simulation}=await import('/sim.mjs');
            const cabinets=[null,null,new Simulation(2,2232).save(),null];
            const powers=[null,null,30,null];
            localStorage.setItem('tamaya.cabinets.2',JSON.stringify({version:2,index:0,wallet:1000,cabinets,powers}));
        }""")
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        p.keyboard.press('3')
        p.locator('#auto').click()
        p.locator('#reserveRail i.lit').nth(1).wait_for(timeout=30000)
        p.keyboard.press('p')
        n=p.locator('#reserveRail i.lit').count()
        assert 1<=n<=10
        p.keyboard.press('1')
        assert p.locator('#reserveRail i.lit').count()==0
        def snapshot():
            return p.evaluate("""()=>{const a=JSON.parse(localStorage.getItem('tamaya.cabinets.2'));
                if(!a)return null;
                const {queue,spin,shots,prizes,hits,missed,spins,balls}=a.cabinets[2];
                return {queue,spins,shots,prizes,hits,missed,active:!!spin,remaining:balls.length,elapsed:spin?.elapsed,
                    balance:a.wallet,earned:a.account.earned,history:a.account.chances,
                    waiting:a.account.pending.length,progress:a.account.progress}}""")
        before=snapshot()
        assert before['queue']==n,(n,before)
        print('Queued by normal play:',n,'shots:',before['shots'],flush=True)
        p.reload(wait_until='load')
        p.locator('body.loaded').wait_for()
        p.locator('#poolLight.on').wait_for()
        after=snapshot()
        assert after['queue']==n
        assert before['spins']==after['spins'] and before['elapsed']==after['elapsed']
        assert p.locator('#live').get_attribute('aria-label').startswith('Crimson Dragon')
        p.keyboard.press('3')
        p.keyboard.press('p')
        p.wait_for_timeout(180)
        assert p.locator('#reserveRail i.lit').count() in (n,n-1)
        assert p.locator('#auto').get_attribute('aria-checked')=='false'
        p.keyboard.press('p')
        shot(p,'restored-reserve')
        for i in range(320):
            p.wait_for_timeout(420)
            end=snapshot()
            if end and not any(end[k] for k in ('remaining','active','waiting','queue','progress')):break
        else:raise AssertionError(end)
        assert end['history']>=1,'The active gold turn should have played after restoring'
        assert end['shots']==before['shots']
        assert end['spins']>=before['spins']+n
        assert end['shots']==end['hits']+end['missed']
        assert end['balance']==1000-end['shots']+end['prizes']+end['earned']
        with urlopen(url+'api/pool',timeout=5) as reply:
            server=json.load(reply)['pool']
        assert [server['hits'],server['misses'],server['chances']]==[end['hits'],end['missed'],end['history']]
        assert not errors,errors
        print('Cabinet switch and page reload restored every reserved turn. Total turns',end['spins'],
              'catches',end['hits'],'draws',end['history'],'final balance',end['balance'],flush=True)
        b.close()

if __name__=='__main__':main()

