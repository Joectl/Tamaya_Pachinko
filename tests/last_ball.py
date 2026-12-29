"""A settled prize must stay out of the usable tray until its reveal."""
from visuals import sync_playwright,watch,browser,pool_server
from screens import ready
from qualifiers_ui import setup

def main():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1280,'height':720}),errors)
        setup(p,url,2,'JP Chance')
        p.evaluate("""()=>{
          const key='tamaya.cabinets.2';
          const save=JSON.parse(localStorage.getItem(key));
          save.wallet=0;
          localStorage.setItem(key,JSON.stringify(save));
        }""")
        ready(p,url)
        p.locator('#award[data-phase=draw]').wait_for()
        assert p.locator('#credit').text_content()=='1'
        p.locator('#pots').click()
        assert p.locator('.history li').count()==0
        assert '0 balls · 0 chances' in p.locator('#content').text_content()
        p.keyboard.press('Escape')
        p.locator('#settings').click()
        p.locator('#stats').click()
        assert 'with 0 balls earned' in p.locator('#content').text_content()
        p.keyboard.press('Escape')
        p.evaluate("""async ()=>{
          const {Simulation}=await import('/sim.mjs');
          const fire=Simulation.prototype.fire;
          window.used=[];
          Simulation.prototype.fire=function(power){
            const fired=fire.call(this,power);
            if(fired)window.used.push(document.querySelector('#award').dataset.phase);
            return fired;
          };
        }""")
        p.keyboard.press('a')
        p.wait_for_timeout(1650)
        assert p.locator('#award').get_attribute('data-phase')=='draw'
        assert p.locator('#credit').text_content()=='0'
        assert p.evaluate('window.used')==['draw']
        assert p.locator('#launch').is_disabled()
        assert p.locator('#auto').is_enabled()
        assert p.locator('#empty').is_hidden()
        p.locator('#award[data-phase=result]').wait_for(timeout=22000)
        for _ in range(20):
            if p.evaluate('window.used.length>1'):break
            p.wait_for_timeout(30)
        assert p.evaluate('window.used[1]')=='result'
        p.keyboard.press('a')
        assert int(p.locator('#credit').text_content().replace(',',''))>0
        assert p.locator('#auto').get_attribute('aria-checked')=='false'
        p.locator('#pots').click()
        assert p.locator('.history li').count()==1
        assert not errors,errors
        print('The last ball launched. Auto-launch waited at zero and resumed on the reveal.')
        b.close()

if __name__=='__main__':main()
