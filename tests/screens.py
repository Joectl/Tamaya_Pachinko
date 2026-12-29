from visuals import ART,pool_server,browser,watch,sync_playwright
import sys
def ready(p,url):
    p.goto(url,wait_until='load')
    try:p.wait_for_selector('body.loaded',timeout=16000)
    except:
        print(p.locator('#bootMsg').text_content());raise
    p.wait_for_timeout(370)
def shot(p,key):
    p.screenshot(path=ART/(key+'.png'))
def main():
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw); errors=[]
        p=watch(b.new_page(viewport={'width':1600,'height':900}),errors)
        ready(p,url)
        shot(p,'start')
        if 'brief' not in sys.argv:
            for w,h in [(1366,720),(1280,800),(1024,768),(960,540),(1440,900),(1920,1080),(1182,849),(414,896),(768,880)]:
                p.set_viewport_size({'width':w,'height':h});p.wait_for_timeout(275)
                shot(p,'res%d'%w)
        p.set_viewport_size({'width':1420,'height':820});p.wait_for_timeout(280)
        p.locator('#auto').click()
        p.wait_for_timeout(3380)
        shot(p,'game')
        p.keyboard.press('F3')
        p.locator('#wire').click();p.locator('#paths').click()
        p.wait_for_timeout(540);shot(p,'debug')
        p.locator('#dgEXJP').click()
        p.locator('#award[data-stage=EXJP][data-phase=result]').wait_for(timeout=42000)
        p.wait_for_timeout(300);shot(p,'exjp')
        p.locator('#dgRestore').click()
        p.locator('#closeDebug').click()
        for i in [1,2,3,0]:
            p.locator('.machine').nth(i).click()
            p.wait_for_timeout(550)
            if i>0:shot(p,'screen%d'%i)
        for n in ['pots','help','online','settings']:
            p.locator('#'+n).click()
            p.wait_for_timeout(260)
            shot(p,n)
            p.keyboard.press('Escape')
        print('Errors:',errors)
        assert not errors
        b.close()
if __name__=='__main__':main()

