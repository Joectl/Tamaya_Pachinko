"""Replay two physical rush catches in a fresh solo profile against a private test service."""
import json,sys,time
from urllib.request import urlopen
from visuals import sync_playwright,watch,browser,pool_server
from screens import ready,shot

def main():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1536,'height':864}),errors)
        p.set_default_timeout(35000)
        p.goto(url+'hall')
        # Fixed seed selects 777 then 227 with the ordinary random generator.
        p.evaluate("""async ()=>{
          const {Simulation}=await import('/sim.mjs');
          const s=new Simulation(0,56),p=s.board.pockets[2];
          s.feature=8;s.wings[2]=1;s.shots=2;
          s.drop(492,p.y-10);s.drop(508,p.y-18);
          const save={version:2,index:0,wallet:998,cabinets:[s.save(),null,null,null],
            returns:[{shots:2,regular:0,chances:0}]};
          localStorage.setItem('tamaya.cabinets.2',JSON.stringify(save));
          localStorage.setItem('tamaya.options.2',JSON.stringify({quiet:false,mute:true}));
        }""")
        if 'slow' in sys.argv:
            def delayed(route):
                req=route.request
                if req.method=='POST' and 'D' in req.post_data_json.get('outcomes',''):
                    time.sleep(1.8)
                route.continue_()
            p.route('**/api/pool',delayed)
        plays=[]
        def received(res):
            if res.request.method=='POST' and res.url.endswith('/api/pool'):
                msg=res.request.post_data_json
                if msg.get('action')=='play':plays.append(msg['outcomes'])
        p.on('response',received)
        def pool():return json.load(urlopen(url+'api/pool',timeout=6))['pool']
        def hud(id):return int(p.locator('#'+id).text_content().replace(',',''))
        def queued():return p.locator('#reserveRail i.lit').count()
        ready(p,url)
        p.evaluate("""async ()=>{
          const {Simulation}=await import('/sim.mjs');
          const emit=Simulation.prototype.emit;
          Simulation.prototype.emit=function(k,d){
            if(k==='result'&&d.code==='D')window.onLanding=this.feature;
            return emit.call(this,k,d);
          };
          const step=Simulation.prototype.step;
          Simulation.prototype.step=function(...args){
            window.dragon=this;
            return step.apply(this,args);
          };
        }""")
        p.locator('#reserve[aria-valuenow="1"]').wait_for()
        assert hud('credit')==1002
        p.wait_for_timeout(2470)
        shot(p,'dragon-rush-pair')
        p.locator('#award[data-board=dragon][data-phase=guide]').wait_for()
        assert hud('credit')==1002 and queued()==1
        assert ''.join(plays)=='RRD',plays
        timer=p.locator('#featureTimer')
        timer.wait_for()
        left=p.evaluate("dragon.feature")
        # The first ball travels 10 units to START before 777 begins.
        assert abs(left-3.1333333333333333)<1e-8 and left==p.evaluate("onLanding"),left
        def frozen():
            assert timer.is_visible() and queued()==1
            assert p.locator('#featureSeconds').inner_text()=='3.1s'
            assert p.locator('#featureLabel').inner_text()=='Rush paused · START +2 & spin'
            assert p.evaluate('dragon.feature===window.left&&dragon.wings[2]===1')
        p.evaluate('x=>window.left=x',left)
        frozen()
        p.locator('#award[data-phase=draw]').wait_for()
        p.wait_for_timeout(980)
        frozen()
        assert hud('credit')==1002
        shot(p,'dragon-rush-paused')
        p.locator('#award[data-phase=result]').wait_for()
        p.wait_for_timeout(180)
        frozen()
        award=p.locator('#award')
        reels=award.get_attribute('data-reels')
        assert queued()==1 and len(reels)==3
        value=pool()['lastWin'] if reels=='777' else (sum(map(int,reels)) if award.get_attribute('data-stage')=='JP' else int(reels))
        assert hud('credit')==1002+value,(reels,value,hud('credit'))
        p.locator('#reserve[aria-valuenow="0"]').wait_for()
        p.wait_for_function('()=>dragon.feature<left-.2')
        assert 2.5<p.evaluate('dragon.feature')<left and timer.is_hidden()
        for _ in range(260):
            if ''.join(plays)=='RRDE':break
            p.wait_for_timeout(60)
        assert ''.join(plays)=='RRDE',plays
        p.wait_for_timeout(220)
        assert hud('credit')==1006+value,(hud('credit'),value)
        result=pool()
        assert (result['hits'],result['misses'],result['chances'])==(2,0,1)
        assert p.locator('#trial').is_hidden() and not errors,errors
        print('Rush held at',round(left,5),'seconds, then resumed. Two START hits, 777 and reserved 227. Stream RRDE, 8 regular balls plus',value,'from',reels)
        b.close()

if __name__=='__main__':main()
