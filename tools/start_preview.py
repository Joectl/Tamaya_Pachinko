"""Show the ordinary START gate and a paused rush on the actual board at matching scale."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from visuals import ROOT,ART,serve,browser,sync_playwright

def main():
    with serve() as url, sync_playwright() as pw:
        b=browser(pw)
        p=b.new_page(viewport={'width':1120,'height':650})
        p.goto(url+'machines.mjs')
        p.set_content("""<!doctype html><meta charset=utf-8>
        <style>
        @font-face{font-family:Barlow;src:url(/vendor/barlow-800.woff2);font-weight:800}
        @font-face{font-family:Barlow;src:url(/vendor/barlow-700.woff2);font-weight:700}
        @font-face{font-family:'DM Sans';src:url(/vendor/dm-sans.woff2);font-weight:100 900}
        *{box-sizing:border-box;margin:0}body{background:#160c0e;color:#fff0d6;font:500 18px 'DM Sans';font-variant-numeric:tabular-nums}
        main{padding:34px 44px 28px;background:radial-gradient(ellipse at 18% -14%,#601e19 0%,transparent 67%),#170d0e}
        header,section,footer,.top,.line{display:flex;justify-content:space-between;align-items:center}
        header{margin-bottom:24px}h1{font:800 43px Barlow;letter-spacing:-1px}
        .kicker{color:#eeb768;font-weight:800;font-size:13px;letter-spacing:3px;margin-bottom:3px}
        .large{color:#ffcd78;font:800 30px Barlow}
        article{width:503px;background:#211414;border:1px solid #674438;border-radius:14px;overflow:hidden}
        article+article{border-color:#da9651;background:#321817}
        .top{padding:12px 22px 14px;font-size:17px;color:#e9c7ab}
        h2{font:700 26px Barlow;color:#ffe7cb}
        canvas{display:block;width:100%;height:278px;border-block:1px solid #644337}
        .data{padding:8px 22px 10px}.line{font-size:18px;padding:6px 0;color:#edd1bd}
        .line+.line{border-top:1px solid #ffffff1f}b{font:700 22px Barlow;color:#fff0db}
        article+article b,article+article h2{color:#ffce79}
        footer{color:#d4b9a9;font-size:16px;margin-top:19px}footer strong{color:#ffd194}
        </style>
        <main><header><div><div class=kicker>TAMAYA PACHINKO &nbsp; / &nbsp; CRIMSON DRAGON</div>
          <h1>START stays open during a rush bonus</h1></div><span class=large>+2 balls per catch</span></header>
        <section></section><footer><span>After the final result, the countdown and reserved spins resume.</span>
        <strong>At full reserve, START pays 7 balls in total.</strong></footer></main>""")
        p.evaluate("""async ()=>{
          const [{makeBoard},{Simulation},{setupBackdrop,drawPocket},{loadArt}]=await Promise.all(
            ['machines','sim','cabinet','renderer'].map(m=>import('/'+m+'.mjs')));
          const art=await loadArt();
          await Promise.all(['700 24px Barlow','800 21px Barlow','700 16px "DM Sans"'].map(f=>document.fonts.load(f)));
          for(const rush of [false,true]){
            const b=makeBoard(0),s=new Simulation(0,321),p=b.pockets[2];
            if(rush){s.feature=4.6;s.wings[p.id]=1;s.step(true)}
            const panel=document.createElement('article');
            panel.innerHTML='<div class="top"><h2>'+(rush?'JP or EXJP during rush':'Regular play')+'</h2><span>'+(rush?'Wide gate':'Standard gate')+'</span></div>'+
              '<canvas width="1002" height="552"></canvas><div class="data">'+
              (rush?'<div class="line">Rush countdown <b>Paused</b></div>'+
                '<div class="line">New spins <b>Saved in the reserve</b></div>':
                '<div class="line">START catch <b>2 balls + a spin</b></div>'+
                '<div class="line">Regular triple other than 777 <b>10s of rush</b></div>')+'</div>';
            document.querySelector('section').append(panel);
            const g=panel.querySelector('canvas').getContext('2d');
            const [x,y,r]=b.m.art,scale=4.95;
            g.translate(501,284);g.scale(scale,scale);g.translate(-p.x,-p.y);
            g.drawImage(art.dragon,500-x*400/r,500-y*400/r,1254*400/r,1254*400/r);
            setupBackdrop(g,b,art);drawPocket(g,p,s,0);
          }
          await document.fonts.ready;
        }""")
        p.locator('main').screenshot(path=ART/'dragon-start.png')
        b.close()
        print('Rendered the regular and paused rush gates using the live START assembly.')
if __name__=='__main__':main()
