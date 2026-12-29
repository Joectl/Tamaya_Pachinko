"""Run a full match with two isolated clients, then exercise the rematch flow."""
import json,sys
from visuals import browser,watch,sync_playwright,pool_server
from screens import ready,shot
from urllib.request import urlopen
def run():
    errors=[]
    seeded='--rush' in sys.argv
    cabinet=0 if seeded else 3 if '--neko' in sys.argv else 2 if '--wheel' in sys.argv else 0 if '--dragon' in sys.argv else 1
    title=['Crimson Dragon','Sakura Moon','Koi Current','Lucky Neko'][cabinet]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p,q=[watch(b.new_page(viewport={'width':1280,'height':720}),errors) for _ in range(2)]
        for player,name in [(p,'Akira'),(q,'Yuki')]:
            ready(player,url)
            player.locator('#poolLight.on').wait_for(timeout=5000)
            if seeded:
                # The unmodified seed 3044 gives 888 then 777 on physical
                # START hits at power 10. Both clients agree on the seed.
                player.evaluate("""async ()=>{
                  const {Online}=await import('/online.mjs');
                  const start=Online.prototype.begin;
                  Online.prototype.begin=function(seed,time){
                    start.call(this,3044,time);
                    const r=window.duel=this.race;
                    const receive=r.receive;
                    window.holds=0;window.moves=0;
                    r.receive=function(msg,now){
                      const left=r.other.feature;
                      receive.call(r,msg,now);
                      if(msg.hold&&left>0){
                        window.holds++;
                        if(r.other.feature!==left)window.moves++;
                      }
                    }
                  }
                }""")
                diff=10-int(player.locator('#powerValue').inner_text())
                key='ArrowLeft' if diff<0 else 'ArrowRight'
                for _ in range(abs(diff)//5):player.keyboard.press('Shift+'+key)
                for _ in range(abs(diff)%5):player.keyboard.press(key)
                assert int(player.locator('#powerValue').inner_text())==10
            if player==p:player.locator('#machines .machine').nth(cabinet).click()
            player.locator('#online').click()
            player.locator('#nickname').fill(name)
        p.locator('#newMatch').click()
        p.locator('#privateRoom').check()
        p.locator('#makeRoom').click()
        try:
            p.locator('#roomCode').wait_for(timeout=26000)
        except:
            print(p.locator('#content').text_content());raise
        code=p.locator('#roomCode').text_content()
        print('Room created',flush=True)
        q.locator('#findMatch').click()
        q.locator('#code').fill(code)
        q.locator('#joinRoom').click()
        try:
            q.locator('#readyNow:enabled').wait_for(timeout=26000)
        except:
            print(q.locator('#content').text_content());raise
        q.locator('#readyNow').click()
        p.locator('#readyNow:enabled').wait_for(timeout=5000)
        p.locator('#readyNow').click()
        for a in [p,q]:
            a.locator('#matchboard').wait_for()
            assert a.locator('#live').get_attribute('aria-label').startswith(title)
            assert a.locator('#pause').is_disabled()
            a.keyboard.press('t')
            assert a.locator('#auto').get_attribute('aria-checked')=='false'
            assert a.locator('#reserve').is_visible()==(cabinet in (0,2))
        print('Match opened on',title,flush=True)
        p.locator('#countdown').wait_for(state='hidden',timeout=7000)
        p.locator('#auto').click()
        q.keyboard.press('Shift+ArrowRight')
        q.keyboard.press('Shift+ArrowRight')
        q.locator('#auto').click()
        if p.locator('#diagnostics').is_visible():
            p.keyboard.press('F3')
            assert p.locator('#mutable').is_hidden()
            assert p.locator('#dgPause').is_disabled()
            p.keyboard.press('F3')
        p.wait_for_timeout(11800)
        print('Live scores',p.locator('#rivals').text_content(),q.locator('#rivals').text_content(),flush=True)
        shot(p,'online_match')
        if p.locator('#sheet').is_visible():
            print(p.locator('#sheet').text_content(),flush=True)
        assert int(p.locator('#credit').text_content())<110
        assert int(q.locator('#credit').text_content())<110
        q.locator('#auto').click()
        q.wait_for_timeout(3500)
        q.keyboard.press('Digit4')
        assert q.locator('#live').get_attribute('aria-label').startswith(title)
        q.locator('#auto').click()
        if seeded:
            p.locator('#featureTimer.rushPaused').wait_for(timeout=15000)
            left,queued=p.evaluate('()=>[duel.mine.feature,duel.mine.queue]')
            assert 3<left<4.6
            p.wait_for_timeout(3600)
            assert p.evaluate('x=>duel.mine.feature===x&&duel.rushPaused',left)
            assert p.evaluate('x=>duel.mine.queue>=x',queued)
            assert q.evaluate('()=>holds>0&&moves===0')
            shot(p,'duel-paused')
            p.wait_for_function('x=>!duel.rushPaused&&duel.mine.feature<x',arg=left,timeout=28000)
            assert q.evaluate('()=>holds>0&&moves===0')
            print('Both clients held rush on the same frame ranges. Remaining',left,'seconds, remote packets',q.evaluate('holds'),flush=True)
        if 'quick' in sys.argv:
            p.locator('#online').click()
            p.locator('#quit').click()
            q.locator('#soloBack').wait_for(timeout=12000)
            q.locator('#soloBack').click()
        else:
            if cabinet==2:
                peak=0
                for _ in range(74):
                    peak=max(peak,*[int(a.locator('#reserve').get_attribute('aria-valuenow')) for a in (p,q)])
                    if peak>=1:break
                    p.wait_for_timeout(500)
                assert 1<=peak<=10,peak
                shot(p,'duel-reserve')
                print('Extra wheel turn stored during live play',flush=True)
            try:
                p.locator('#again').wait_for(timeout=66000)
                q.locator('#again').wait_for(timeout=9000)
            except:
                for a in (p,q):print(a.locator('body').inner_text()[-800:],flush=True)
                raise
            shot(p,'online_results')
            assert 'reserved spins' in p.locator('#content').text_content()
            numbers=lambda page:[int(x.replace(',','')) for x in page.locator('.finalScores li b').all_inner_texts()]
            assert len(numbers(p))==2 and numbers(p)==numbers(q) and min(numbers(q))>=0
            print('Match verified',numbers(p),flush=True)
            p.wait_for_timeout(4000)
            pool=json.load(urlopen(url+'api/pool',timeout=6))['pool']
            assert pool['jp']==1000 and pool['ex']==5000
            assert pool['hits']==pool['misses']==0
            def match_pots(page):
                return tuple(float(page.locator(k).text_content().replace(',','')) for k in ['#jp','#exjp'])
            room_totals=match_pots(p)
            assert room_totals==match_pots(q)
            print('Room jackpots',room_totals,'solo pool',pool,flush=True)
            for a in [p,q]:
                if cabinet in (0,2):assert a.locator('#reserveRail i.lit').count()==0
            q.locator('#again').click()
            p.locator('#again:enabled').wait_for(timeout=5000)
            p.locator('#again').click()
            p.locator('#countdown').wait_for()
            q.locator('#countdown').wait_for()
            assert match_pots(p)==match_pots(q)==room_totals
            print('Rematch kept both room jackpots',flush=True)
            p.locator('#online').click()
            p.locator('#quit').click()
            q.locator('#soloBack').wait_for(timeout=14000)
            q.locator('#soloBack').click()
        print('Disconnect restored local cabinets',flush=True)
        for player in (p,q):
            data=player.evaluate("JSON.parse(localStorage.getItem('tamaya.cabinets.2'))")
            assert all(x['shots']==x['regular']==x['chances']==0 for x in data['returns'])
            assert all(x.get('duel') for x in data['account']['history'])
        print('Free match play was excluded from all four solo return counters.',flush=True)
        assert p.locator('#live').get_attribute('aria-label').startswith(title)
        assert q.locator('#live').get_attribute('aria-label').startswith('Crimson Dragon')
        assert not errors,errors
        b.close()
if __name__=='__main__': run()

