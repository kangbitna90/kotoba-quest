import http.server, socketserver, threading, os, shutil
os.environ["LD_LIBRARY_PATH"]="/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright
SITE="/tmp/kq_site"; shutil.rmtree(SITE, ignore_errors=True); os.makedirs(SITE)
os.symlink("/workspace/kotoba-quest/dist", os.path.join(SITE,"sub"))
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory=SITE,**k)
    def log_message(self,*a): pass
class S(socketserver.ThreadingTCPServer): allow_reuse_address=True
srv=S(("127.0.0.1",4542),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
BTN="""() => { const g=window.kotobaQuest.game; const out=[]; const visit=(o)=>{ if(o.list)o.list.forEach(visit); if(o.cfg&&o.labelText){const m=o.getWorldTransformMatrix(); out.push({lab:o.labelText.text,x:m.tx,y:m.ty,vis:o.visible});} else if(o.classDef){out.push({lab:'CARD:'+o.classDef.id,x:o.x,y:o.y,vis:o.visible});} }; g.scene.getScenes(true).forEach(s=>s.children.list.forEach(visit)); return out; }"""
def click(pg,prefix):
    for b in pg.evaluate(BTN):
        if prefix in b["lab"] and b["vis"]:
            pg.mouse.click(b["x"], b["y"]); return True
    return False
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={"width":1280,"height":800}); pg=ctx.new_page()
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:4542/sub/"); pg.wait_for_timeout(3000)
    pg.mouse.click(640,528); pg.wait_for_timeout(900); click(pg,"CARD:mage"); pg.wait_for_timeout(900); click(pg,"로 시작")
    for _ in range(60):
        pg.wait_for_timeout(250)
        if pg.evaluate("() => { const s=window.kotobaQuest.game.scene.getScene('VillageScene'); return !!(s&&s.player); }"): break
    pg.wait_for_timeout(4000)
    pg.screenshot(path="/workspace/downloads/kotoba-quest-06-webgl.png")
    print({"errors":errs[:3], "renderer":pg.evaluate("() => window.kotobaQuest.game.renderer.type"), "fps":pg.evaluate("() => Math.round(window.kotobaQuest.game.loop.actualFps)")})
    b.close()
srv.shutdown()
