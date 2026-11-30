import http.server, socketserver, threading, os
os.environ["LD_LIBRARY_PATH"]="/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*a,**k): super().__init__(*a,directory="/workspace/kotoba-quest/dist",**k)
    def log_message(self,*a): pass
class S(socketserver.ThreadingTCPServer): allow_reuse_address=True
srv=S(("127.0.0.1",4543),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
BTN="""() => { const g=window.kotobaQuest.game; const out=[]; const visit=(o)=>{ if(o.list)o.list.forEach(visit); if(o.cfg&&o.labelText){const m=o.getWorldTransformMatrix(); const cam=o.scene.cameras.main; const sf=o.scrollFactorX??1; out.push({lab:o.labelText.text,x:m.tx-cam.scrollX*sf,y:m.ty-cam.scrollY*sf,vis:o.visible,en:o.enabled});} }; g.scene.getScenes(true).forEach(s=>s.children.list.forEach(visit)); return out; }"""
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--disable-webgl"]); pg=b.new_context(viewport={"width":1280,"height":800}).new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.goto("http://127.0.0.1:4543/"); pg.wait_for_timeout(1500)
    pg.mouse.click(640,528); pg.wait_for_timeout(400)
    pg.mouse.click(281,223); pg.wait_for_timeout(400)
    pg.mouse.click(640,752)
    for _ in range(40):
        pg.wait_for_timeout(200)
        if pg.evaluate("() => { const s=window.kotobaQuest.game.scene.getScene('VillageScene'); return !!(s&&s.player); }"): break
    pg.evaluate("() => { const s=window.kotobaQuest.game.scene.getScene('VillageScene'); s.player.setPosition(760, s.groundY-60); window.kotobaQuest.characterSystem.addReview('水','水'); }")
    pg.wait_for_timeout(500)
    pg.mouse.click(1162,726); pg.wait_for_timeout(700)
    btn=[x for x in pg.evaluate(BTN) if "복습" in x["lab"]][0]
    print("review btn:", btn)
    pg.mouse.click(btn["x"], btn["y"]); pg.wait_for_timeout(600)
    pg.screenshot(path="/workspace/downloads/kotoba-quest-02e-review-filter.png")
    print("cards after filter:", pg.evaluate("""() => { const s=window.kotobaQuest.game.scene.getScene('VillageScene'); const m=s.modal; const panel=m.list[1]; const content=panel.list.find(o=>o.type==='Container'&&o.list.length&&o.list[0].type==='Container'); return {labels: pg=0}; }"""))
    print("buttons now:", [x["lab"] for x in pg.evaluate(BTN) if "복습" in x["lab"] or "전체" in x["lab"]])
    print("errors:", errs[:3])
    b.close()
srv.shutdown()
