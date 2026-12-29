"""Exercise the public control surface in a fresh profile. Log actual contacts without changing their outcomes."""
from visuals import sync_playwright,watch,browser,pool_server
from screens import ready,shot
from urllib.request import urlopen
import json

def main():
    with pool_server() as url,sync_playwright() as pw:
        errors=[]
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1600,'height':900}),errors)
        p.set_default_timeout(17500)
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        def totals():return json.load(urlopen(url+'api/pool',timeout=8))['pool']
        def amount():return int(p.locator('#credit').inner_text().replace(',',''))
        def do(*ids):
            p.keyboard.press('F3')
            for key in ids:p.locator('#dg'+key).click()
            p.keyboard.press('F3')
        def pay(amount):
            p.wait_for_function("v=>Number(document.querySelector('#credit').innerText.replaceAll(',',''))===v",arg=amount)
        before=totals()
        p.evaluate("""async ()=>{
          const {Simulation}=await import('/sim.mjs');
          const {Renderer}=await import('/renderer.mjs');
          const drawEvent=Renderer.prototype.event;
          Renderer.prototype.event=function(k,d){
            drawEvent.call(this,k,d);
            if(k==='payout'&&d.tag==='Start')window.catchLabels=this.fx.filter(f=>f.tag==='Start').map(f=>f.x);
          };
          const emit=Simulation.prototype.emit;
          window.log=[];
          Simulation.prototype.emit=function(k,d){
            window.dragon=this;
            if(['stop','brake','result','payout','catch'].includes(k))log.push({k,d,t:this.time});
            return emit.call(this,k,d);
          }
        }""")
        do('Regular')
        p.wait_for_function('()=>window.dragon?.spin?.elapsed>2.8')
        assert p.evaluate('dragon.spin.locks===2&&dragon.digits.slice(0,2).join("")==="77"')
        assert amount()==1000
        shot(p,'dragon-brake')
        pay(1004)
        hits=p.evaluate("log.filter(e=>e.k==='stop').map(e=>e.t)")
        assert abs(hits[2]-hits[1]-3.2)<.01
        assert p.evaluate("log.filter(e=>e.k==='brake').length")>=22
        assert p.locator('#award').is_hidden()
        do('Rush')
        pay(1037)
        assert p.evaluate("dragon.feature>9&&dragon.digits.join('')==='888'")
        p.wait_for_timeout(890)
        do('Start','Start')
        pay(1041)
        assert p.evaluate('dragon.queue===1&&dragon.spin!==null&&dragon.feature>0')
        assert p.evaluate("log.filter(e=>e.k==='catch').every(e=>e.d.code==='R')")
        assert p.evaluate('new Set(catchLabels).size')==2
        p.wait_for_timeout(380)
        shot(p,'dragon-rush')
        # The ordinary START and overflow prizes remain separate for accounting,
        # but should display one legible total when the tenth light is on.
        do('Pause','Fill','Start','Step')
        pay(1048)
        assert p.locator('#delta').text_content()=='+7'
        assert p.locator('#reserveCount').text_content()=='10 / 10'
        assert p.evaluate("log.filter(e=>e.k==='payout').slice(-2).map(e=>e.d.value)") == [2,5]
        assert p.evaluate("log.filter(e=>e.k==='catch').at(-1).d.code")=='H'
        do('Pause')
        shot(p,'dragon-rush-full')
        p.locator('#trial').click()
        pay(1000)
        do('ZeroJP')
        p.locator('#award[data-reach=active]').wait_for()
        p.wait_for_timeout(1560)
        shot(p,'dragon-brake-jp-zero')
        p.locator('#award[data-reels="000"][data-phase=result]').wait_for()
        assert p.locator('#award').get_attribute('data-stage')=='JP'
        assert p.locator('#awardText').inner_text()=='0 + 0 + 0 = 0 balls'
        assert amount()==1000
        p.locator('#trial').click()
        assert p.locator('#award').is_hidden() and p.locator('#chanceLights').is_hidden()
        assert amount()==1000 and before==totals() and not errors,errors
        print('Regular 776 and rush 888, rush START, full reserve +7 and JP 000 passed. Tray and live meters unchanged.')
        b.close()
if __name__=='__main__':main()
