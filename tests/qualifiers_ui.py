"""Play a staged single-ball save through the actual client and local jackpot server."""
from visuals import sync_playwright,watch,browser,pool_server
from screens import ready,shot
import json
from urllib.request import urlopen

# Pick a reproducible simulation seed for a desired landing, then restore
# the ball just above START / SPIN. No debug, forced draw or server mock.
def setup(p,url,index,goal):
    p.goto(url+'hall')
    p.evaluate("""async ([i,want])=>{
      const {Simulation}=await import('/sim.mjs');
      const {wheelValues}=await import('/machines.mjs');
      let seed=1;
      for(;seed<3000;seed++){
        const sample=new Simulation(i,seed);
        sample.startSpin();
        const hit=i===0?(sample.spin.symbols.join('')==='777'?'777':sample.spin.prize):wheelValues[sample.spin.slot];
        if(hit===want&&(i!==0||want!==4||sample.spin.symbols.join('')==='776'))break;
      }
      if(seed>=3000)throw Error('No suitable seed');
      const sim=new Simulation(i,seed);
      const pocket=sim.board.pockets.find(p=>p.type===(i?'wheel':'start'));
      sim.shots=1;
      // Approach both edges of the wider START below its brass guide pin.
      // The previous opening did not allow this much lateral clearance.
      const offset=i===0?(want===33?-8.3:8.3):0;
      if(!sim.drop(pocket.x+offset,pocket.y-(i===0?15:.01)))throw Error('Fixture failed');
      const cabinets=[null,null,null,null];
      cabinets[i]=sim.save();
      const returns=[];
      returns[i]={shots:1,regular:0,chances:0};
      localStorage.setItem('tamaya.cabinets.2',JSON.stringify({version:2,index:i,wallet:999,cabinets,returns}));
      localStorage.setItem('tamaya.options.2',JSON.stringify({quiet:false,mute:true}));
    }""",[index,goal])

def run():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        browser_instance=browser(pw)
        def pool():
            with urlopen(url+'api/pool',timeout=6) as res:
                return json.load(res)['pool']
        for i,goal,base,qualifies in [(0,4,1005,False),(0,33,1034,False),(2,8,1008,False),
                                       (2,25,1025,False),(0,'777',1001,True),(2,'JP Chance',1000,True)]:
            before=pool()
            p=watch(browser_instance.new_page(viewport={'width':1536,'height':864}),errors)
            p.set_default_timeout(9500)
            setup(p,url,i,goal)
            events=[]
            def received(res):
                if res.request.method=='POST' and res.url.endswith('/api/pool'):
                    msg=res.request.post_data_json
                    if msg.get('action')=='play':events.append(msg['outcomes'])
            p.on('response',received)
            ready(p,url)
            p.locator('#poolLight.on').wait_for()
            for _ in range(165):
                if len(''.join(events))>=2:break
                p.wait_for_timeout(65)
            expected='R'+('D' if qualifies else 'E') if i==0 else 'W'+('K' if qualifies else 'L')
            assert ''.join(events)==expected,(goal,events)
            now=pool()
            assert now['hits']==before['hits']+1
            assert now['misses']==before['misses']
            assert now['chances']==before['chances']+int(qualifies)
            credit=lambda:int(p.locator('#credit').text_content().replace(',',''))
            p.wait_for_timeout(165)
            assert credit()==base,(goal,credit(),base)
            assert p.locator('#award').is_hidden()
            if i==2 and goal==25:shot(p,'koi-pays-25')
            if qualifies:
                key='dragon' if i==0 else 'tide'
                shot(p,key+'-landing')
                p.locator('#award[data-board="'+key+'"]').wait_for()
                if i==0:
                    p.locator('#award[data-phase=guide]').wait_for()
                    assert p.locator('#dragonKey').is_visible()
                    assert p.locator('#featureTimer').is_hidden()
                    assert p.locator('#dragonKey .keyReels').all_text_contents()==['777','999']
                    assert p.locator('#dragonKey .keyRow strong').all_text_contents()==['Win JP','Enter EXJP Chance','Add the digits']
                    assert p.locator('#dragonKey .keyRow em').all_text_contents()==['1.95%','7.25%','90.8%']
                    p.wait_for_timeout(280)
                    shot(p,'crimson-paytable')
                    p.keyboard.press('h')
                    p.wait_for_timeout(1760)
                    p.keyboard.press('Escape')
                    assert p.locator('#award').get_attribute('data-phase')=='guide'
                    p.locator('#award[data-phase=draw]').wait_for()
                    assert p.locator('#dragonKey').is_visible()
                    p.set_viewport_size({'width':960,'height':540})
                    p.wait_for_timeout(300)
                    shot(p,'crimson-compact')
                else:assert p.locator('#dragonKey').is_hidden()
                p.locator('#award[data-phase=result]').wait_for(timeout=33000)
                p.wait_for_timeout(130)
                if i==2:assert credit()>base,(goal,credit())
                if i==0:
                    digits=p.locator('#award').get_attribute('data-reels')
                    assert len(digits)==3 and digits.isdigit()
                    stage=p.locator('#award').get_attribute('data-stage')
                    if digits=='777':assert credit()-base>=1000
                    elif stage=='JP':assert credit()-base==sum(map(int,digits))
                    else:assert credit()-base==int(digits)
                    print('Verified a committed',stage,'stop',digits,'paying',credit()-base)
            else:
                p.wait_for_timeout(400)
                assert p.locator('#award').is_hidden() and credit()==base
                if i==0 and goal==4:shot(p,'crimson-regular-776')
            total=credit()-999
            p.locator('#settings').click()
            p.locator('#stats').click()
            stat=p.locator('.measured').nth(i)
            assert stat.locator('b').text_content()==f'{total*100:,.2f}%'
            assert f'1 shot · {total:,} ' in stat.locator('small').text_content()
            if goal=='JP Chance':shot(p,'solo-returns')
            print('Dragon' if i==0 else 'Koi',goal,'only its expected payout and chance, tray',credit(),flush=True)
            p.close()
        assert not errors,errors
        browser_instance.close()
        done=pool()
        assert done['chances']==2 and done['hits']==6
        print('Six live stops, two JP Chances. Matching service and HUD totals.')
if __name__=='__main__':run()

