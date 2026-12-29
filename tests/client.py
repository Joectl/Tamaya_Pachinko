"""Settings, play controls, saved slots, practice isolation and switching servers."""
from visuals import watch,browser,sync_playwright
from screens import shot,ready
from net_game import pool_server
import json
from decimal import Decimal
from urllib.request import urlopen

def amount(p,id):
    return Decimal(p.locator('#'+id).text_content().replace(',',''))
def replace(p):
    with p.expect_navigation(timeout=13000,wait_until='load'):
        p.locator('#applyNet').click()
    p.locator('body.loaded').wait_for()
    p.wait_for_timeout(260)
def settings(p):
    p.locator('#settings').click()
    p.locator('#chooseNet').click()
def main():
    errors=[]
    with pool_server() as url,pool_server() as other,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1440,'height':810}),errors)
        p.set_default_timeout(5500)
        # Choose the PC practice profile before loading the desktop menu.
        p.add_init_script("if(!localStorage.getItem('tamaya.connection.v1'))localStorage.setItem('tamaya.connection.v1',JSON.stringify({mode:'practice'}))")
        ready(p,url+'?client=1')
        assert 'Practice' in p.locator('#poolMode').inner_text()
        p.keyboard.press('2')
        initial_power=amount(p,'powerValue')
        expected_power=min(initial_power+5,100)-1
        p.keyboard.press('Shift+ArrowRight')
        p.keyboard.press('ArrowLeft')
        assert amount(p,'powerValue')==expected_power
        p.keyboard.press('Space')
        p.locator('#credit').filter(has_text='999').wait_for(timeout=1800)
        p.keyboard.press('p')
        p.wait_for_timeout(500)
        assert p.locator('#pauseShade').is_visible()
        p.locator('#resume').click()
        p.keyboard.down('Space')
        p.wait_for_timeout(1270)
        p.keyboard.up('Space')
        p.wait_for_timeout(180)
        p.keyboard.press('p')
        p.keyboard.press('F3')
        assert p.locator('#diagnostics').is_visible()
        assert p.locator('#dgPause').inner_text()=='Resume'
        assert int(p.locator('#metrics b').nth(2).inner_text())>=3
        orig=[amount(p,k) for k in ('credit','dgJValue','dgEValue')]
        p.locator('#dgMiss').click()
        assert amount(p,'dgJValue')==orig[1]+Decimal('.05')
        assert amount(p,'dgEValue')==orig[2]+Decimal('.25')
        p.locator('#dgJP').click()
        assert amount(p,'dgJValue')==1000
        assert amount(p,'dgEValue')==orig[2]+Decimal('.25')
        p.locator('#dgMiss').click()
        p.locator('#dgEXJP').click()
        assert amount(p,'dgJValue')==Decimal('1000.05')
        assert amount(p,'dgEValue')==5000
        p.locator('#award[data-stage=EXJP][data-phase=result]').wait_for(timeout=33000)
        p.wait_for_timeout(215)
        assert amount(p,'credit')==orig[0]+int(orig[1]+Decimal('.05'))+int(orig[2]+Decimal('.50'))
        p.locator('#wire').click()
        p.locator('#paths').click()
        p.keyboard.press('F3')
        p.locator('#trial').click()
        p.keyboard.press('p')
        p.wait_for_timeout(250)
        assert [amount(p,k) for k in ('credit','dgJValue','dgEValue')]==orig
        p.keyboard.press('F3')
        for k in ('wire','paths'):
            assert p.locator('#'+k).get_attribute('aria-pressed')=='false'
        p.keyboard.press('F3')
        print('Inputs, debit, pause, isolated test wins and exit verified.',flush=True)
        p.keyboard.press('m')
        p.locator('#settings').click()
        p.locator('#togglequiet').click()
        p.locator('#togglequality').click()
        p.locator('#chooseNet').click()
        p.locator('[data-mode=server]').click()
        p.locator('#address').fill('http://outside.example')
        p.locator('#applyNet').click()
        p.locator('#netProblem').wait_for()
        p.locator('#address').fill(other)
        shot(p,'connection')
        replace(p)
        p.locator('#poolLight.on').wait_for()
        assert amount(p,'credit')==1000
        assert p.locator('#mute').get_attribute('aria-label')=='Unmute'
        assert p.locator('#live').get_attribute('aria-label').startswith('Crimson Dragon')
        p.keyboard.press('3')
        p.keyboard.press('a')
        p.wait_for_timeout(7600)
        p.keyboard.press('a')
        p.wait_for_timeout(8100)
        p.keyboard.press('F3')
        p.wait_for_timeout(310)
        for _ in range(70):
            if int(p.locator('#metrics b').first.text_content())==0:break
            p.wait_for_timeout(450)
        p.keyboard.press('F3')
        p.wait_for_timeout(1450)
        server=json.load(urlopen(other+'api/pool',timeout=5),parse_float=Decimal)['pool']
        assert server['misses']>0
        assert server['hits']+server['misses']>=12
        assert amount(p,'jp')==server['jp'],(amount(p,'jp'),server)
        tray=amount(p,'credit')
        print('Private HTTP service, play and payouts verified',server,flush=True)
        p.locator('#pots').click()
        p.locator('#poolSettings').click()
        p.locator('[data-mode=practice]').click()
        replace(p)
        assert [amount(p,k) for k in ('credit','jp','exjp')]==orig
        assert amount(p,'powerValue')==expected_power
        assert p.locator('#live').get_attribute('aria-label').startswith('Sakura Moon')
        p.locator('#online').click()
        p.locator('[data-mode=server]').click()
        assert p.locator('#address').input_value()==other+'api/pool'
        replace(p)
        p.locator('#poolLight.on').wait_for()
        assert p.locator('#live').get_attribute('aria-label').startswith('Koi Current')
        assert amount(p,'credit')==tray
        p.locator('#settings').click()
        assert p.locator('#togglequality').get_attribute('aria-checked')=='false'
        p.locator('#about').click()
        p.locator('#licenses').click()
        p.locator('#licenseText').filter(has_text='DM-SANS').wait_for()
        assert len(p.locator('#licenseText').inner_text())>10000
        print('Separate trays, selected board, power, preferences and notices verified.',flush=True)
        assert not errors,errors
        b.close()
if __name__=='__main__':main()

