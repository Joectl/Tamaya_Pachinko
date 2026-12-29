"""Inspect the independent ten-slot queues through normal controls and F3."""
from visuals import pool_server,sync_playwright,browser,watch
from screens import ready,shot
def run():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1550,'height':880}),errors)
        p.set_default_timeout(5500)
        ready(p,url)
        shot(p,'reserve-empty')
        for i in [0,1,2,3]:
            p.locator('#machines .machine').nth(i).click()
            if i%2:
                assert p.locator('#reserve').is_hidden()
                continue
            assert p.locator('#reserve').is_visible()
            p.keyboard.press('F3')
            p.locator('#dgPause').click()
            p.locator('#dgExtra').click()
            assert p.locator('#reserveRail i.lit').count()==0
            p.locator('#dgExtra').click()
            assert p.locator('#reserveRail i.lit').count()==1
            p.locator('#dgFill').click()
            assert p.locator('#reserveRail i.lit').count()==10
            assert p.locator('#reserveCount').text_content()=='10 / 10'
            p.locator('#dgFill').click()
            assert p.locator('#credit').text_content()=='1,000'
            p.locator('#dgExtra').click()
            assert p.locator('#reserveRail i.lit').count()==10
            p.wait_for_timeout(300)
            assert p.locator('#credit').text_content()=='1,005'
            shot(p,'reserve-debug-'+str(i))
            p.locator('#dgPause').click();p.keyboard.press('F3')
            p.wait_for_timeout(600)
            shot(p,'reserve-full-'+str(i))
            p.locator('#reserve[aria-valuenow="9"]').wait_for(timeout=42000)
            shot(p,'reserve-next-'+str(i))
            p.locator('#trial').click()
            assert p.locator('#reserveRail i.lit').count()==0
            assert p.locator('#credit').text_content()=='1,000'
        print('Separate spin bar, 0 / 1 / 10 queue, overflow, automatic replay and clean restore verified.')
        assert not errors,errors
        b.close()
if __name__=='__main__':run()

