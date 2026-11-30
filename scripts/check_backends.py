"""Checks both render backends (Canvas + WebGL) and a viewport change at DPR 3."""
import http.server
import json
import os
import socketserver
import threading

os.environ.setdefault(
    "LD_LIBRARY_PATH", "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", "")
)
from playwright.sync_api import sync_playwright  # noqa: E402

DIST = "/workspace/kotoba-quest/dist"
PORT = 4533

INFO_JS = """
() => {
  const g = window.kotobaQuest.game;
  const s = g.scene.getScenes(true)[0];
  const cam = s.cameras.main;
  const c = g.canvas;
  const r = c.getBoundingClientRect();
  return {
    renderer: g.renderer.type === 1 ? 'canvas' : g.renderer.type === 2 ? 'webgl' : g.renderer.type,
    backing: [c.width, c.height],
    css: [Math.round(r.width), Math.round(r.height)],
    dpr: window.devicePixelRatio,
    scale: [g.scale.width, g.scale.height, g.scale.zoom],
    cam: [cam.width, cam.height, cam.zoomX, Math.round(cam.scrollX), Math.round(cam.scrollY)],
    scene: s.scene.key,
    player: s.player ? [Math.round(s.player.x), Math.round(s.player.y)] : null,
    ui: s.uiRoot ? [Math.round(s.uiRoot.x), Math.round(s.uiRoot.y)] : null,
  };
}
"""

CLICK_JS = """
(prefix) => {
  const g = window.kotobaQuest.game;
  const out = [];
  const visit = (o) => {
    if (o.list) o.list.forEach(visit);
    if ((o.cfg && typeof o.cfg.onClick === 'function') || o.classDef) {
      const cam = o.scene.cameras.main;
      const m = o.getWorldTransformMatrix();
      const sfx = o.scrollFactorX ?? 1, sfy = o.scrollFactorY ?? 1;
      const wx = m.tx - cam.scrollX * sfx, wy = m.ty - cam.scrollY * sfy;
      const mat = cam.matrix.matrix;
      const zoom = cam.zoomX || 1;
      out.push({label: o.classDef ? 'CARD:' + o.classDef.id : ((o.labelText && o.labelText.text) || o.cfg.label),
                x: (mat[0]*wx + mat[2]*wy + mat[4]) / zoom,
                y: (mat[1]*wx + mat[3]*wy + mat[5]) / zoom,
                vis: o.visible && o.alpha > 0.3});
    }
  };
  g.scene.getScenes(true).forEach((s) => s.children.list.forEach(visit));
  return out.filter((b) => b.vis && b.label.includes(prefix));
}
"""


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=DIST, **k)

    def log_message(self, *a):
        pass


class S(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def click(page, prefix):
    for b in page.evaluate(CLICK_JS, prefix):
        page.mouse.click(b["x"], b["y"])
        return (b["label"], b["x"], b["y"])
    return None


def find(page, prefix):
    for b in page.evaluate(CLICK_JS, prefix):
        return b
    return None


def main():
    server = S(("127.0.0.1", PORT), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    results = {}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()  # WebGL enabled if available
            for label, args in (("webgl", []), ("canvas", ["--disable-webgl"])):
                b = p.chromium.launch(args=args)
                ctx = b.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=3)
                page = ctx.new_page()
                errs = []
                page.on("console", lambda m: errs.append(("console", m.text)) if m.type == "error" else None)
                page.on("pageerror", lambda e: errs.append(("pageerror", str(e))))
                page.goto(f"http://127.0.0.1:{PORT}/")
                page.wait_for_timeout(2600)
                step = {"title": page.evaluate(INFO_JS)}
                step["start"] = click(page, "모험 시작")
                page.wait_for_timeout(700)
                step["card"] = click(page, "CARD:warrior")
                page.wait_for_timeout(300)
                step["begin"] = click(page, "로 시작")
                page.wait_for_timeout(2500)
                step["village"] = page.evaluate(INFO_JS)
                page.screenshot(path=f"/workspace/downloads/check-{label}-village.png")

                # walk right for a while, then re-read: the UI layer must move with
                # the camera (same screen position) and the camera must have scrolled.
                for _ in range(3):
                    page.keyboard.down("ArrowRight")
                    page.wait_for_timeout(900)
                    page.keyboard.up("ArrowRight")
                    page.wait_for_timeout(120)
                step["after_walk"] = page.evaluate(INFO_JS)
                # Stand the player next to the teacher (software WebGL runs too slow
                # to walk there reliably) and open the 한자 학당 modal.
                page.evaluate(
                    "() => { const s = window.kotobaQuest.game.scene.getScene('VillageScene'); s.player.x = 760; }"
                )
                page.wait_for_timeout(1600)
                btn = find(page, "한자 학당")
                step["ctx_button"] = [btn["label"], btn["x"], btn["y"]] if btn else None
                if btn:
                    page.mouse.click(btn["x"], btn["y"])
                page.wait_for_timeout(1200)
                page.screenshot(path=f"/workspace/downloads/check-{label}-modal.png")
                step["modal_open"] = page.evaluate(
                    "() => { const s = window.kotobaQuest.game.scene.getScene('VillageScene'); return !!s.modal; }"
                )
                step["modal_close"] = click(page, "닫기")
                page.wait_for_timeout(400)

                # viewport change (rotate to landscape-ish) must not break anything
                page.set_viewport_size({"width": 844, "height": 390})
                page.wait_for_timeout(1800)
                step["resized"] = page.evaluate(INFO_JS)
                page.screenshot(path=f"/workspace/downloads/check-{label}-resized.png")
                step["errors"] = errs
                results[label] = step
                ctx.close()
                b.close()
            browser.close()
    finally:
        server.shutdown()
    print(json.dumps(results, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
