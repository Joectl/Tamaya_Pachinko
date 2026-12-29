"""An older private jackpot service must never settle a draw on mismatched odds."""
from urllib.request import urlopen
import json
from visuals import sync_playwright,watch,pool_server,browser
from screens import ready
from qualifiers_ui import setup

def main():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1280,'height':720}),errors)
        p.set_default_timeout(12000)
        setup(p,url,0,4)
        def previous(route):
            route.fulfill(status=200,json={'v':9,'error':'bad'})
        p.route('**/api/pool',previous)
        ready(p,url)
        p.locator('#poolMode').filter(has_text='Update needed').wait_for()
        p.locator('#credit').filter(has_text='1,005').wait_for()
        def pending():
            return p.evaluate("JSON.parse(localStorage.getItem('tamaya.cabinets.2'))?.account?.pending")
        def pool():
            return json.load(urlopen(url+'api/pool',timeout=6))['pool']
        for _ in range(30):
            if pending()=='RE':break
            p.wait_for_timeout(250)
        assert pending()=='RE',pending()
        assert pool()['hits']==0
        p.unroute('**/api/pool',previous)
        p.reload(wait_until='load')
        p.locator('#poolLight.on').wait_for()
        for _ in range(30):
            if not pending() and pool()['hits']==1:break
            p.wait_for_timeout(250)
        assert pending()=='' and pool()['hits']==1 and pool()['chances']==0
        assert p.locator('#credit').text_content().replace(',','')=='1005'
        assert not errors,errors
        b.close()
        print('Old server detected. One edge catch and one spin reconciled after the update.')

if __name__=='__main__':main()
