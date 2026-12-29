"""Exercise the visible Dragon bonus, START, reserve and rush clock on an isolated cabinet."""
from visuals import sync_playwright,watch,browser,pool_server
from screens import ready,shot
from urllib.request import urlopen
import json

def main():
    with pool_server() as url,sync_playwright() as pw:
        errors=[]
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1440,'height':900}),errors)
        p.set_default_timeout(22000)
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        def totals():return json.load(urlopen(url+'api/pool',timeout=6))['pool']
        def amount():return int(p.locator('#credit').inner_text().replace(',',''))
        def press(*ids):
            p.keyboard.press('F3')
            for key in ids:p.locator('#dg'+key).click()
            p.keyboard.press('F3')
        before=totals()
        p.evaluate("""async ()=>{
          const {Simulation}=await import('/sim.mjs');
          const step=Simulation.prototype.step;
          window.heldFrames=0;
          Simulation.prototype.step=function(...args){
            window.dragon=this;
            const left=this.feature;
            step.apply(this,args);
            if(args[1]&&left>0){
              if(!window.heldFrames)window.frozen=left;
              if(left!==this.feature||left!==window.frozen)window.moved=true;
              window.heldFrames++;
            }
          }
        }""")
        press('Rush')
        p.wait_for_function('()=>window.dragon?.feature>9')
        p.wait_for_timeout(500)
        press('NearEx')
        def check(stage,phase,queue):
            p.locator('#award[data-stage='+stage+'][data-phase='+phase+']').wait_for()
            p.locator('#featureTimer.rushPaused').wait_for()
            assert p.evaluate('dragon.feature===frozen&&frozen>0&&dragon.wings[2]===1&&!window.moved')
            assert p.evaluate('q=>dragon.queue===q&&!dragon.spin',queue)
            assert p.locator('#featureLabel').inner_text()=='Rush paused · START +2 & spin'
            assert p.evaluate("""()=>{
              const el=document.querySelector('#featureTimer');
              const b=el.getBoundingClientRect();
              return el.scrollWidth<=el.clientWidth+1&&b.left>=0&&b.right<=innerWidth&&
                b.bottom<=innerHeight&&document.querySelector('#featureSeconds').innerText===frozen.toFixed(1)+'s'
            }""")
        check('JP','guide',0)
        check('JP','draw',0)
        press('Start')
        p.wait_for_function('()=>dragon.queue===1')
        assert amount()==1035
        p.wait_for_timeout(1300)
        shot(p,'rush-chain-jp')
        p.keyboard.press('F3')
        p.locator('#dgRushClock[data-state="Bonus pause"]').wait_for()
        assert p.locator('#dgRushTime').inner_text()==p.evaluate("frozen.toFixed(3)+' s'")
        assert p.locator('#dgRushClock').evaluate("""clock=>{
          const m=clock.getBoundingClientRect();
          return m.top>=0&&m.bottom<=innerHeight&&clock.contains(document.elementFromPoint(m.x+8,m.y+8));
        }""")
        shot(p,'rush-debug')
        p.keyboard.press('F3')
        check('JP','upgrade',1)
        assert p.locator('#award').get_attribute('data-reels')=='999'
        check('EXJP','guide',1)
        check('EXJP','draw',1)
        press('Start')
        p.wait_for_function('()=>dragon.queue===2')
        assert amount()==1037
        p.wait_for_timeout(1300)
        shot(p,'rush-chain-exjp')
        p.set_viewport_size({'width':960,'height':540})
        p.wait_for_timeout(450)
        check('EXJP','draw',2)
        shot(p,'rush-chain-compact')
        p.set_viewport_size({'width':1440,'height':900})
        check('EXJP','result',2)
        assert p.locator('#award').get_attribute('data-reels')=='778'
        p.wait_for_timeout(1300)
        check('EXJP','result',2)
        assert amount()==1815
        shot(p,'rush-chain-result')
        p.locator('#award').wait_for(state='hidden')
        p.wait_for_function('()=>dragon.feature<frozen-.35')
        assert p.evaluate('frozen-dragon.feature<1.1&&dragon.queue===1&&dragon.spin!==null&&!window.moved')
        assert p.locator('#featureTimer').is_hidden()
        print('Rush paused at',round(p.evaluate('frozen'),6),'s for',p.evaluate('heldFrames'),'ticks through JP 999, EXJP 778 and both result holds. Two catches paid +4 and queued two turns. Countdown and spin resumed.')
        shot(p,'rush-chain-resumed')
        # Cover a second entry with a spin already active and all 10 reserve
        # lights filled. The extra pocket catch must pay exactly 2 + 5.
        p.evaluate('()=>{window.heldFrames=0;window.moved=false}')
        press('NearEx','Fill','Start')
        p.locator('#reserve[aria-valuenow="10"]').wait_for()
        p.wait_for_function("()=>document.getElementById('featureLabel').textContent==='Rush paused · START +2 & +5'")
        assert amount()==1822
        held=p.evaluate('()=>[dragon.feature,dragon.spin.elapsed,dragon.queue]')
        p.wait_for_timeout(440)
        assert held==p.evaluate('()=>[dragon.feature,dragon.spin.elapsed,dragon.queue]')
        assert not p.evaluate('window.moved')
        shot(p,'rush-bonus-full')
        p.locator('#trial').click()
        assert amount()==1000 and totals()==before and not errors,errors
        b.close()

if __name__=='__main__':main()
