"""Test a spectator's read-only status display against a running game pool."""
from visuals import browser,watch,sync_playwright,ART
from net_game import pool_server
from screens import shot
from urllib.request import Request,urlopen
import json
def main():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1500,'height':900}),errors)
        p.goto(url+'hall')
        p.locator('#status.on').wait_for(timeout=5000)
        assert p.locator('#jp').text_content()=='1,000.00'
        assert '777 only' in p.locator('.paths').inner_text()
        assert 'gold JP Chance slice' in p.locator('.paths').inner_text()
        assert p.locator('#url').input_value()==url+'api/pool'
        def send(**kw):
            return json.load(urlopen(Request(url+'api/pool',data=json.dumps(dict(v=10,**kw)).encode()),timeout=6))
        token=send(action='open')['token']
        send(action='play',token=token,outcomes='M'*31+'HHHH',seq=1)
        p.locator('#jp').filter(has_text='1,001.55').wait_for(timeout=10000)
        assert p.locator('#ex').text_content()=='5,007.75'
        assert p.locator('#played').text_content()=='35'
        assert p.locator('#hits').text_content()=='4'
        shot(p,'display')
        p.locator('#odds summary').click()
        assert p.locator('#rates tr').count()==4
        assert p.locator('#rates tr').first.locator('td').all_text_contents()==['1.95%','7.25%','10.8%']
        assert all(value in p.locator('.stops').inner_text() for value in ['999','000','007','777','20.37%','19.02%'])
        p.screenshot(path=ART/'display-odds.png',full_page=True)
        p.set_viewport_size({'width':390,'height':844})
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        p.screenshot(path=ART/'display-phone-odds.png',full_page=True)
        p.locator('#odds summary').click()
        p.evaluate('window.scrollTo(0,0)')
        shot(p,'display-phone')
        assert not errors,errors
        b.close()
        print('Spectator view showed live totals after 35 results.')
if __name__=='__main__':main()

