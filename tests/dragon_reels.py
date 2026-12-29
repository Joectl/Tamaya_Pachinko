"""Use isolated buttons to check 284 -> 14, 999 -> 405 / 007 / 000 and both odds displays."""
from visuals import sync_playwright, watch, browser, pool_server
from screens import ready, shot
from urllib.request import urlopen
import json

def main():
    errors=[]
    with pool_server() as url, sync_playwright() as pw:
        b=browser(pw)
        p=watch(b.new_page(viewport={'width':1536,'height':864}),errors)
        p.set_default_timeout(22000)
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        def pot():
            with urlopen(url+'api/pool',timeout=6) as res:return json.load(res)['pool']
        def amount():return int(p.locator('#credit').inner_text().replace(',',''))
        initial=pot()
        p.locator('#pots').click()
        assert all(x in p.locator('#content').inner_text() for x in ['999','007','000'])
        assert p.locator('.odds strong').all_text_contents()==['1.95%','7.25%','90.8%','10.8%','89.2%']
        p.keyboard.press('Escape')
        p.keyboard.press('F3')
        p.locator('#dgSum').click()
        p.keyboard.press('F3')
        p.locator('#award[data-phase=guide]').wait_for()
        assert p.locator('#dragonKey .keyReels').all_text_contents()==['777','999']
        assert amount()==1000
        p.locator('#award[data-phase=result][data-reels="284"]').wait_for()
        p.wait_for_timeout(185)
        assert amount()==1014
        assert '2 + 8 + 4 = 14' in p.locator('#awardText').inner_text()
        shot(p,'crimson-sum')
        p.keyboard.press('F3')
        p.locator('#dgNumber').click()
        p.keyboard.press('F3')
        p.locator('#award[data-phase=upgrade][data-reels="999"]').wait_for()
        assert amount()==1014
        p.wait_for_timeout(130)
        shot(p,'crimson-999')
        p.locator('#award[data-stage=EXJP][data-phase=guide]').wait_for()
        assert p.locator('#dragonKey .keyRow:visible em').all_text_contents()==['10.8%','89.2%']
        p.wait_for_timeout(200)
        shot(p,'crimson-ex-key')
        p.locator('#award[data-phase=result][data-reels="405"]').wait_for()
        assert amount()==1419
        p.wait_for_timeout(220)
        shot(p,'crimson-number')
        assert '405 pays 405' in p.locator('#awardText').inner_text()
        p.locator('#pots').click()
        assert '999 → 405' in p.locator('.history').inner_text()
        assert '284' in p.locator('.history').inner_text()
        p.keyboard.press('Escape')
        for button,digits,expected in [('dgSeven','007',1426),('dgZero','000',1426)]:
            before=amount()
            p.keyboard.press('F3')
            p.locator('#'+button).click()
            p.keyboard.press('F3')
            p.locator('#award[data-phase=upgrade][data-reels="999"]').wait_for()
            assert amount()==before
            p.locator('#award[data-stage=EXJP][data-phase=result][data-reels="'+digits+'"]').wait_for()
            p.wait_for_timeout(210)
            assert p.locator('#awardText').inner_text()==digits+' pays '+str(int(digits))+' balls'
            assert amount()==expected
            assert p.locator('#jp').inner_text().strip()=='1,000.00'
            assert p.locator('#exjp').inner_text().strip()=='5,000.00'
            shot(p,'crimson-'+digits)
            p.locator('#pots').click()
            item=p.locator('.history li').first
            assert '999 → '+digits in item.inner_text()
            assert item.locator('strong').inner_text()==('+7' if digits=='007' else '0 balls')
            p.keyboard.press('Escape')
            print(digits,'paid',expected-before,'and kept both pots unchanged.',flush=True)
        for button,stage,digits,expected in [('dgNear','JP','776',1446),('dgNearEx','EXJP','778',2224)]:
            before=amount()
            p.keyboard.press('F3')
            p.locator('#'+button).click()
            p.keyboard.press('F3')
            p.locator('#award[data-stage="'+stage+'"][data-phase=draw]').wait_for()
            assert p.locator('#chanceLights').is_visible()
            p.locator('#award[data-stage="'+stage+'"][data-reach=active]').wait_for()
            p.wait_for_timeout(2100)
            assert p.locator('#award').get_attribute('data-reach')=='active'
            assert amount()==before
            assert p.locator('#award').get_attribute('data-reels') is None
            shot(p,'crimson-third-'+stage)
            p.locator('#award[data-phase=result][data-reels="'+digits+'"]').wait_for()
            p.wait_for_timeout(500)
            assert amount()==expected
            assert p.locator('#award').get_attribute('data-win')==('small' if stage=='JP' else 'medium')
            shot(p,'crimson-'+digits)
            print(stage,digits,'paid exactly',expected-before,'ordinary balls',flush=True)
        p.locator('#trial').click()
        assert p.locator('#chanceLights').is_hidden()
        assert amount()==1000 and initial==pot()
        for i in [1,2,3]:
            p.locator('#machines .machine').nth(i).click()
            p.keyboard.press('F3')
            assert not p.locator('#dgReels').is_visible()
            p.keyboard.press('F3')
            p.locator('#pots').click()
            shown=p.locator('.odds strong').all_text_contents()
            expected=p.evaluate("""async i=>{
              const {chanceRates,rateText}=await import('/progressive.mjs'),r=chanceRates[i];
              return [r.jp,r.upgrade,r.small,r.ex,r.medium].map(rateText)
            }""",i)
            assert shown==expected
            p.keyboard.press('Escape')
        # Load a completed pair of local receipts into a disposable save. Both
        # results must still be there when the client validates history at boot.
        p.goto(url+'hall')
        p.evaluate("""async ()=>{
            const {resolveChance,basePool,chanceRates}=await import('/progressive.mjs');
            const save=JSON.parse(localStorage.getItem('tamaya.cabinets.2'));
            const pool=basePool();
            const history=[0,7].map(value=>{
                const rolls=[chanceRates[0].jp,chanceRates[0].ex,value];
                return {...resolveChance(pool,0,()=>rolls.shift()),time:Date.now()};
            });
            const r=chanceRates[0];
            const rolls=[r.jp+r.upgrade,0];
            history.push({...resolveChance(pool,0,()=>rolls.shift()),time:Date.now()});
            Object.assign(save.account,{history,earned:7,chances:3});
            save.wallet+=7;
            save.index=0;
            localStorage.setItem('tamaya.cabinets.2',JSON.stringify(save));
        }""")
        ready(p,url)
        p.locator('#poolLight.on').wait_for()
        assert amount()==1007
        p.locator('#pots').click()
        rows=p.locator('.history li')
        assert rows.count()==3 and '999 → 000' in rows.nth(0).inner_text()
        assert '999 → 007' in rows.nth(1).inner_text()
        assert '000 · JP Chance' in rows.nth(2).inner_text()
        assert rows.locator('strong').all_text_contents()==['0 balls','+7','0 balls']
        assert pot()==initial
        print('A reload preserved JP and EXJP 000 and EXJP 007 in order without paying them again.',flush=True)
        b.close()
        assert not errors,errors
        print('284 paid 14. 999 opened EXJP, 405 paid 405. All four guides matched the server rules. Debug was isolated.')
if __name__=='__main__':main()

