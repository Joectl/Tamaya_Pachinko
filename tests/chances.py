"""Run both themed stages on each machine and verify the isolated payouts."""
from visuals import pool_server,sync_playwright,browser,watch
from screens import ready,shot
from urllib.request import urlopen
import json
from decimal import Decimal
def value(p,k):
    return Decimal(p.locator('#'+k).text_content().replace(',',''))
def main():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1510,'height':860}),errors)
        p.set_default_timeout(23000)
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        shot(p,'updated')
        p.locator('#pots').click()
        shot(p,'updated_rules')
        p.keyboard.press('Escape')
        for i,key in enumerate(['dragon','kitsune','tide','neko']):
            p.locator('#machines .machine').nth(i).click()
            p.keyboard.press('F3')
            p.locator('#dgMiss').click(modifiers=['Shift'])
            for j in range(3):p.locator('#dgMiss').click()
            assert value(p,'dgJValue')==Decimal('1001.15') and value(p,'dgEValue')==Decimal('5005.75')
            p.evaluate("""()=>{
                window.chanceClock=[];
                const el=document.getElementById('award');
                window.measureDraw?.disconnect();
                window.measureDraw=new MutationObserver(()=>{
                    window.chanceClock.push([el.dataset.stage,el.dataset.phase,performance.now()]);
                });
                window.measureDraw.observe(el,{attributes:true,attributeFilter:['data-phase']});
            }""")
            p.locator('#dgEXJP').click()
            p.keyboard.press('F3')
            if i==0:
                p.locator('#award[data-phase=guide]').wait_for()
                p.wait_for_timeout(300)
                shot(p,'dragon-guide')
                assert p.locator('#dragonKey').is_visible()
                assert p.locator('#dragonKey .keyRow').all_inner_texts()[0].lower().endswith('1.95%')
                assert '999' in p.locator('#awardText').text_content()
            else:assert p.locator('#dragonKey').is_hidden()
            p.locator('#award[data-board="'+key+'"][data-stage="JP"][data-phase="draw"]').wait_for()
            p.wait_for_timeout(720)
            shot(p,key+'-draw')
            p.locator('#award[data-phase=upgrade]').wait_for()
            if i==0:assert p.locator('#award').get_attribute('data-reels')=='999'
            shot(p,key+'-upgrade')
            p.locator('#award[data-stage=EXJP][data-phase=draw]').wait_for()
            if i==0:
                assert p.locator('#dragonTarget').text_content()=='Win EXJP'
                assert p.locator('#dragonRate').text_content()=='10.8%'
                assert p.locator('#otherRate').text_content()=='89.2%'
                assert p.locator('#otherRule').text_content()=='Win that number'
                assert p.locator('#dragonKey .violetKey').is_hidden()
            p.wait_for_timeout(770)
            shot(p,key+'-ex')
            p.locator('#award[data-stage=EXJP][data-phase=result]').wait_for()
            p.wait_for_timeout(240)
            if i==0:assert p.locator('#award').get_attribute('data-reels')=='777'
            shot(p,key+'-win')
            timeline={(stage,phase):ms for stage,phase,ms in p.evaluate('chanceClock')}
            jp=timeline['JP','upgrade']-timeline['JP','draw']
            ex=timeline['EXJP','result']-timeline['EXJP','draw']
            for ms,target in [(jp,[8400,4600,4800,4500][i]),(ex,[10200,5600,5800,5500][i])]:
                assert target-180<=ms<=target+2600,(key,timeline)
            print(key,'spinning time',round(jp),round(ex),'ms',flush=True)
            assert value(p,'jp')==Decimal('1001.15') and value(p,'exjp')==Decimal('5000.00')
            assert value(p,'credit')==6005
            p.keyboard.press('F3')
            p.locator('#dgMiss').click()
            p.locator('#dgJP').click()
            p.locator('#award[data-stage=JP][data-phase=result]').wait_for()
            assert value(p,'credit')==7006
            assert value(p,'jp')==Decimal('1000.00') and value(p,'exjp')==Decimal('5000.25')
            shot(p,key+'-jp')
            p.locator('#dgRestore').click();p.keyboard.press('F3')
            assert value(p,'credit')==1000
            assert value(p,'jp')==1000 and value(p,'exjp')==5000
            print(key,'both stages, floor, reset and exit verified',flush=True)
        pool=json.load(urlopen(url+'api/pool',timeout=6))['pool']
        assert pool['version']==0
        assert not errors,errors
        b.close()
if __name__=='__main__':main()

