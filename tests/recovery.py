"""Lose a settlement response, save during the outage, restart and reconcile."""
import json
from urllib.request import urlopen
from visuals import browser,watch,sync_playwright,pool_server
from screens import ready
def run():
    errors=[]
    with pool_server() as url,sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1280,'height':780}),errors)
        p.set_default_timeout(8500)
        flags={'offline':False,'lost':False}
        def network(route):
            if flags['offline']:
                route.abort('internetdisconnected');return
            msg=route.request.post_data_json if route.request.method=='POST' else None
            if msg and msg.get('action')=='play' and not flags['lost']:
                # Commit the ball results, then drop the response on the way back.
                result=route.fetch();assert result.ok
                flags['lost']=True;flags['offline']=True
                route.abort('internetdisconnected');return
            route.continue_()
        p.route('**/api/pool',network)
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        p.keyboard.press('2')
        p.locator('#auto').click()
        p.wait_for_timeout(12700)
        p.locator('#auto').click()
        p.locator('#poolMode').filter(has_text='Reconnecting').wait_for()
        assert flags['lost']
        p.keyboard.press('F3');p.wait_for_timeout(350)
        shots=int(p.locator('#metrics b').nth(2).text_content())
        assert shots>13
        for _ in range(80):
            if p.locator('#metrics b').first.inner_text()=='0':break
            p.wait_for_timeout(500)
        p.keyboard.press('F3');p.keyboard.press('p')
        p.wait_for_timeout(2500)
        def saved():return p.evaluate("JSON.parse(localStorage.getItem('tamaya.cabinets.2'))")
        before=saved();account=before['account']
        assert len(account['pending'])==shots,(len(account['pending']),shots)
        assert account['size']>0
        print('Persisted',shots,'pending results and an unconfirmed request.',flush=True)
        flags['offline']=False
        p.reload(wait_until='load')
        p.locator('body.loaded').wait_for()
        p.locator('#poolLight.on').wait_for()
        for _ in range(60):
            if not saved()['account']['pending']:break
            p.wait_for_timeout(400)
        p.wait_for_timeout(350)
        state=saved();a=state['account'];s=state['cabinets'][1]
        pool=json.load(urlopen(url+'api/pool',timeout=5))['pool']
        assert not a['pending']
        assert pool['hits']+pool['misses']==s['shots']==shots,(pool,shots)
        assert pool['hits']==s['hits'] and pool['misses']==s['missed']
        assert a['chances']==s['jackpots'] and len(a['history'])==min(s['jackpots'],20)
        assert all(x['board']==1 for x in a['history'])
        assert state['wallet']==1000-shots+s['prizes']+a['earned']
        print('Recovered exactly once:',shots,'shots,',pool['hits'],'catches,',len(a['history']),'awards. Tray, progress and meters match.',flush=True)
        assert not errors,errors
        b.close()
if __name__=='__main__':run()

