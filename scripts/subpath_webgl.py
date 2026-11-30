import http.server, socketserver, threading, os, shutil, json
os.environ["LD_LIBRARY_PATH"]="/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright

SITE="/tmp/kq_site"
shutil.rmtree(SITE, ignore_errors=True)
os.makedirs(SITE)
os.symlink("/workspace/kotoba-quest/dist", os.path.join(SITE, "sub"))

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=SITE,**k)
    def log_message(self,*a): pass
class S(socketserver.ThreadingTCPServer): allow_reuse_address=True
srv=S(("127.0.0.1",4541),H); threading.Thread(target=srv.serve_forever,daemon=True).start()

BTN="""() => { const g=window.kotobaQuest.game; const out=[]; const visit=(o)=>{ if(o.list)o.list.forEach(visit); if(o.cfg&&o.labelText){const m=o.getWorldTransformMatrix(); const cam=o.scene.cameras.main; const sf=o.scrollFactorX??1; out.push({lab:o.labelText.text,x:m.tx-cam.scrollX*sf,y:m.ty-cam.scrollY*sf,vis:o.visible});} else if(o.classDef){const m=o.getWorldTransformMatrix(); const cam=o.scene.cameras.main; const sf=o.scrollFactorX??1; out.push({lab:'CARD:'+o.classDef.id,x:m.tx-cam.scrollX*sf,y:m.ty-cam.scrollY*sf,vis:o.visible});} }; g.scene.getScenes(true).forEach(s=>s.children.list.forEach(visit)); return out; }"""

def click(pg, prefix):
    for b in pg.evaluate(BTN):
        if prefix in b["lab"] and b["vis"]:
            pg.mouse.click(b["x"], b["y"]); return True
    return False

with sync_playwright() as p:
    for label, args, shot in [("subpath+canvas", ["--disable-webgl"], "kotoba-quest-05-subpath.png"),
                              ("webgl", [], "kotoba-quest-06-webgl.png")]:
        b=p.chromium.launch(args=args); ctx=b.new_context(viewport={"width":1280,"height":800}); pg=ctx.new_page()
        errs=[]
        pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://127.0.0.1:4541/sub/"); pg.wait_for_timeout(2500)
        ok1 = any("모험 시작" in x["lab"] for x in pg.evaluate(BTN))
        pg.mouse.click(640,528); pg.wait_for_timeout(400)
        ok2 = click(pg,"CARD:")
        pg.wait_for_timeout(400); click(pg,"로 시작")
        ready=False
        for _ in range(40):
            pg.wait_for_timeout(200)
            if pg.evaluate("() => { const s=window.kotobaQuest.game.scene.getScene('VillageScene'); return !!(s&&s.player); }"):
                ready=True; break
        pg.wait_for_timeout(600)
        pg.screenshot(path=f"/workspace/downloads/{shot}")
        print(label, {"title":ok1,"card":ok2,"village":ready,"renderer":pg.evaluate("() => window.kotobaQuest.game.renderer.type"),"errors":errs[:3]})
        b.close()
srv.shutdown()
