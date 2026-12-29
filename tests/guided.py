"""Exercise the exact solo strategy controls in a throwaway browser profile."""
from visuals import sync_playwright, watch, browser, pool_server
from screens import ready, shot
from qualifiers_ui import setup

def main():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1536,'height':864}),errors)
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        choices=p.evaluate("""async ()=> (await import('/strategy.mjs')).strategies""")
        estimates,sizes=p.evaluate("""async ()=> {
            const {estimates,sampleSizes}=await import('/estimates.mjs')
            return [estimates,sampleSizes]
        }""")
        def power():
            return int(p.locator('#powerValue').text_content())
        def guided():
            return 'Guided launch' in p.locator('#auto').text_content()
        def enabled():
            return p.locator('#auto').get_attribute('aria-checked')=='true'
        # Record the actual dial and tick that reach the game engine. The
        # wrapper observes launches in this temporary profile without changing them.
        def observe():
            p.evaluate("""async ()=>{
          const {Simulation}=await import('/sim.mjs');
          const fire=Simulation.prototype.fire;
          window.guidedShots=[];
          Simulation.prototype.fire=function(power){
            const shot={power,tick:this.tick,board:this.index,cooldown:this.cooldown,
              remaining:this.feature,activeBalls:this.balls.length,clear:!this.balls.some(b=>b.track||b.y<330)};
            const fired=fire.call(this,power);
            if(fired)window.guidedShots.push(shot);
            return fired;
          };
        }""")
        observe()
        for i,plan in enumerate(choices):
            p.keyboard.press(str(i+1))
            assert not guided() and not enabled()
            assert power()==plan['power']
            p.keyboard.press('ArrowRight' if power()<100 else 'ArrowLeft')
            before=power()
            p.keyboard.press('h')
            p.get_by_role('button',name='Strategy',exact=True).click()
            assert str(plan['power'])+'%' in p.locator('#content').text_content()
            assert p.locator('.guideMetrics strong').all_text_contents()==[str(plan['power'])+'%',estimates[i]]
            assert f'{sizes[i]:,} simulated shots' in p.locator('#content').text_content()
            assert p.locator('#content').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            if i==0:
                p.locator('#guidePlay').wait_for()
                shot(p,'strategy')
            p.set_viewport_size({'width':960,'height':540})
            assert p.locator('.paper').evaluate('el=>el.scrollHeight<=el.clientHeight+1')
            if i==0:shot(p,'guide-small')
            p.set_viewport_size({'width':1536,'height':864})
            p.locator('#guidePlay').click()
            assert enabled() and guided() and power()==plan['power']
            p.wait_for_timeout(700)
            if i==0:shot(p,'guiding')
            for _ in range(450):
                if p.evaluate('i=>window.guidedShots.filter(s=>s.board===i).length>=3',i):break
                p.wait_for_timeout(100)
            else:raise AssertionError('Did not launch three balls on board '+str(i))
            p.keyboard.press('t')
            launches=p.evaluate('i=>window.guidedShots.filter(s=>s.board===i)',i)
            for j,s in enumerate(launches):
                rush=s['remaining']>plan.get('delay',0) and 'active' in plan
                assert s['power']==(plan['active'] if rush else plan['power']),s
                if plan.get('clear') and not rush:assert s['clear'],s
                if plan.get('single'):assert s['activeBalls']==0,s
                if j:
                    delta=s['tick']-launches[j-1]['tick']
                    expected=int(s['cooldown']*plan.get('pace',1)+.5)
                    if plan.get('clear') or plan.get('single'):assert delta>=expected
                    else:assert delta==expected,(delta,expected)
            print('Guided shots',i+1,'at ticks',[s['tick'] for s in launches][:4],
                  'with power',[s['power'] for s in launches][:4],flush=True)
            assert not guided() and not enabled() and power()==before
            p.keyboard.press('t')
            assert guided() and enabled()
            p.keyboard.press('ArrowRight' if power()<100 else 'ArrowLeft')
            assert enabled() and not guided()
            p.keyboard.press('a')
            assert not enabled()
            p.keyboard.press('t')
            assert guided()
            p.keyboard.press(str((i+1)%4+1))
            assert not guided() and not enabled()
            saved=p.evaluate("JSON.parse(localStorage.getItem('tamaya.cabinets.2'))")
            assert saved['returns'][i]['shots']==saved['cabinets'][i]['shots']
            assert saved['returns'][i]['regular']==saved['cabinets'][i]['prizes']
            assert saved['cabinets'][i]['shots']>0 and saved['powers'][i]==before
        assert not errors,errors
        p.reload()
        p.locator('body.loaded').wait_for()
        assert not guided() and not enabled()
        assert power()==saved['powers'][0]
        print('Guided launch used each cabinet strategy, respected manual overrides and kept saved power.')
        # Start with an ordinary START catch whose independent roll lands on
        # a non-seven triple. Follow the guided cadence while the gate
        # is open and check that the regular reels remain visible.
        setup(p,url,0,33)
        ready(p,url)
        observe()
        p.locator('#credit').filter(has_text='1,034').wait_for(timeout=16000)
        assert p.locator('#award').is_hidden()
        p.keyboard.press('t')
        plan=choices[0]
        p.wait_for_function('delay=>window.guidedShots.some(s=>s.remaining<=delay)',
                            arg=plan.get('delay',0),timeout=65000)
        assert guided() and power()==plan['power']
        p.keyboard.press('t')
        launches=p.evaluate('window.guidedShots')
        rapid=[s for s in launches if s['remaining']>plan.get('delay',0)]
        spaced=[s for s in launches if s['remaining']<=plan.get('delay',0)]
        assert len(rapid)>=5 and spaced,launches
        assert all(s['power']==plan.get('active',plan['power']) for s in rapid)
        assert all(s['power']==plan['power'] and (not plan.get('clear') or s['clear']) for s in spaced)
        assert all(y['tick']-x['tick']==x['cooldown'] for x,y in zip(rapid,rapid[1:]))
        assert any(not s['clear'] for s in rapid)
        assert not guided() and not enabled()
        assert not errors,errors
        print('Guided Dragon rush fired',len(rapid),'shots and continued at',plan['power'],'percent.')
        b.close()

if __name__=='__main__':main()
