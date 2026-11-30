"""End-to-end verification for KOTOBA QUEST in headless Chromium (desktop + mobile)."""
import http.server
import json
import os
import socketserver
import threading
import time

os.environ.setdefault(
    "LD_LIBRARY_PATH",
    "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu:" + os.environ.get("LD_LIBRARY_PATH", ""),
)

from playwright.sync_api import sync_playwright  # noqa: E402

DIST = "/workspace/kotoba-quest/dist"
PORT = 4518
SHOTS = "/workspace/downloads"

BUTTONS_JS = """
() => {
  const g = window.kotobaQuest && window.kotobaQuest.game;
  if (!g) return [];
  const out = [];
  // Screen (CSS px) position of a game object, through its camera matrix, so the
  // same maths works for world, UI-layer and DPR-zoomed cameras alike.
  const toScreen = (obj, cam) => {
    const sfx = typeof obj.scrollFactorX === 'number' ? obj.scrollFactorX : 1;
    const sfy = typeof obj.scrollFactorY === 'number' ? obj.scrollFactorY : 1;
    const m = obj.getWorldTransformMatrix();
    const wx = m.tx - cam.scrollX * sfx;
    const wy = m.ty - cam.scrollY * sfy;
    const mat = cam.matrix.matrix;
    const px = mat[0] * wx + mat[2] * wy + mat[4];
    const py = mat[1] * wx + mat[3] * wy + mat[5];
    const zoom = cam.zoomX || 1;
    return { x: px / zoom, y: py / zoom };
  };
  const visit = (obj, sceneKey) => {
    if (obj.list) obj.list.forEach((c) => visit(c, sceneKey));
    try {
      const cam = obj.scene && obj.scene.cameras ? obj.scene.cameras.main : null;
      if (!cam) return;
      if (obj.cfg && typeof obj.cfg.onClick === 'function') {
        const p = toScreen(obj, cam);
        const lbl = (obj.labelText && obj.labelText.text) ? obj.labelText.text : obj.cfg.label;
        out.push({scene: sceneKey, label: lbl, x: p.x, y: p.y,
                  visible: obj.visible && obj.alpha > 0.3, enabled: !!obj.enabled});
      } else if (obj.getData && obj.getData('kanjiChar')) {
        const p = toScreen(obj, cam);
        out.push({scene: sceneKey, label: 'KANJI:' + obj.getData('kanjiChar'), x: p.x, y: p.y,
                  visible: obj.visible && obj.alpha > 0.3, enabled: true});
      } else if (obj.classDef) {
        const p = toScreen(obj, cam);
        const b = obj.getBounds ? obj.getBounds() : null;
        out.push({scene: sceneKey, label: 'CARD:' + obj.classDef.id, x: p.x, y: p.y,
                  visible: obj.visible && obj.alpha > 0.3, enabled: true,
                  w: b ? b.width * cam.zoomX / cam.zoomX : 0, h: b ? b.height : 0});
      }
    } catch (e) {}
  };
  g.scene.getScenes(true).forEach((s) => s.children.list.forEach((c) => visit(c, s.scene.key)));
  return out;
}
"""

CANVAS_JS = """
() => {
  const g = window.kotobaQuest && window.kotobaQuest.game;
  if (!g) return null;
  const c = g.canvas;
  const r = c.getBoundingClientRect();
  return {
    backing: {w: c.width, h: c.height},
    css: {w: Math.round(r.width), h: Math.round(r.height)},
    dpr: window.devicePixelRatio,
    zoom: g.scale.zoom,
    camZoom: g.scene.getScenes(true)[0].cameras.main.zoomX,
    view: window.kotobaQuest.view ? {...window.kotobaQuest.view} : null,
  };
}
"""

LAYOUT_JS = """
() => {
  const g = window.kotobaQuest && window.kotobaQuest.game;
  if (!g) return null;
  const s = g.scene.getScene('BootScene');
  const cards = (s.cards || []).map((card) => {
    const texts = card.list.filter((c) => c.type === 'Text');
    const name = texts[1];
    const tagline = texts[2];
    const desc = texts[3];
    const tb = tagline.getBounds();
    const db = desc.getBounds();
    const nb = name.getBounds();
    return {
      id: card.classDef.id,
      nameBottom: Math.round(nb.bottom * 10) / 10,
      taglineTop: Math.round(tb.top * 10) / 10,
      taglineBottom: Math.round(tb.bottom * 10) / 10,
      descTop: Math.round(db.top * 10) / 10,
      overlap: Math.round(Math.max(nb.bottom - tb.top, tb.bottom - db.top) * 10) / 10,
    };
  });
  const btns = [];
  const visit = (o) => {
    if (o.list) o.list.forEach(visit);
    if (o.cfg && typeof o.cfg.onClick === 'function') {
      btns.push({label: (o.labelText && o.labelText.text) || o.cfg.label,
                 left: o.x - o.cfg.width / 2, right: o.x + o.cfg.width / 2,
                 top: o.y - o.cfg.height / 2, bottom: o.y + o.cfg.height / 2});
    }
  };
  s.children.list.forEach(visit);
  const back = btns.find((b) => b.label.includes('돌아가기') || b.label.trim() === '←');
  const start = btns.find((b) => b.label.includes('선택하세요') || b.label.includes('로 시작'));
  return {
    cards,
    backBtn: back || null,
    startBtn: start || null,
    footerGap: back && start ? Math.round((start.left - back.right) * 10) / 10 : null,
  };
}
"""

STATE_JS = """
() => {
  const g = window.kotobaQuest && window.kotobaQuest.game;
  if (!g) return null;
  const cs = window.kotobaQuest.characterSystem;
  return {
    active: g.scene.getScenes(true).map((s) => s.scene.key),
    player: cs.data ? {hp: Math.round(cs.data.player.hp), maxHp: cs.data.player.maxHp,
                       mp: Math.round(cs.data.player.mp), maxMp: cs.data.player.maxMp,
                       gold: cs.data.player.gold, level: cs.data.player.level,
                       exp: cs.data.player.exp, expNext: cs.data.player.expNext,
                       gauge: cs.data.player.gauge, combo: cs.data.player.combo,
                       classId: cs.data.player.classId} : null,
    review: cs.data ? cs.data.review.length : 0,
    mastery: cs.data ? cs.data.mastery : {},
    defeated: cs.data ? cs.data.defeatedSlimes : [],
  };
}
"""

QUIZ_JS = """
() => {
  const g = window.kotobaQuest.game;
  const s = g.scene.getScene('BattleScene');
  if (!s || !s.quiz) return null;
  return {phase: s.phase, sub: s.quiz.sub, prompt: s.quiz.prompt, answer: s.quiz.answer,
          options: s.quiz.options, type: s.quiz.type, enemyHp: s.enemyHp,
          enemyMaxHp: s.enemyMaxHp};
}
"""

VILLAGE_JS = """
() => {
  const g = window.kotobaQuest.game;
  const s = g.scene.getScene('VillageScene');
  if (!s || !s.player) return null;
  return {x: Math.round(s.player.x), y: Math.round(s.player.y), nearest: s.nearest ? s.nearest.id : null,
          groundY: s.groundY};
}
"""

FIELD_JS = """
() => {
  const g = window.kotobaQuest.game;
  const s = g.scene.getScene('FieldScene');
  if (!s || !s.player) return null;
  return {x: Math.round(s.player.x), slimes: s.slimes ? s.slimes.map((m) => Math.round(m.x)) : []};
}
"""

STUDY_JS = """
() => {
  const g = window.kotobaQuest.game;
  const cs = window.kotobaQuest.characterSystem;
  const s = g.scene.getScene('VillageScene');
  if (!s || !s.studyMode) return null;
  return {
    mode: s.studyMode,
    kanji: s.studyKanji,
    quiz: s.studyQuiz,
    answerIndex: s.studyAnswerIndex,
    reward: s.studyReward,
    cards: (s.studyCards || []).map((c) => ({char: c.char, mastery: cs.masteryOf(c.char)})),
  };
}
"""

STUDY_OVERLAP_JS = """
() => {
  const g = window.kotobaQuest.game;
  const s = g.scene.getScene('VillageScene');
  const root = s && s.modal;
  if (!root) return null;
  const texts = [];
  const visit = (o) => {
    if (o.list) o.list.forEach(visit);
    if (o.type === 'Text' && o.visible && o.alpha > 0.05 && o.text && o.text.trim()) {
      const b = o.getBounds();
      if (b.width > 1 && b.height > 1) {
        texts.push({t: o.text.replace(/\\s+/g, ' ').slice(0, 28), x: b.x, y: b.y, w: b.width, h: b.height});
      }
    }
  };
  visit(root);
  const overlaps = [];
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i];
      const b = texts[j];
      const ow = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oh = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ow > 2 && oh > 2) overlaps.push({a: a.t, b: b.t, ow: Math.round(ow), oh: Math.round(oh)});
    }
  }
  return {texts: texts.length, overlaps: overlaps};
}
"""

SKILL_JS = """
() => {
  const g = window.kotobaQuest.game;
  const s = g.scene.getScene('BattleScene');
  if (!s) return null;
  const q = s.quiz;
  return {phase: s.phase, bonus: s.skillBonusLabel || '', kanji: q ? q.kanjiId : null,
          mastery: q ? window.kotobaQuest.characterSystem.masteryOf(q.kanjiId) : 0};
}
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST, **kwargs)

    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


class Session:
    def __init__(self, page, errors, name):
        self.page = page
        self.errors = errors
        self.name = name
        self.log = []

    def note(self, msg):
        print(f"[{self.name}] {msg}", flush=True)
        self.log.append(msg)

    def buttons(self):
        return self.page.evaluate(BUTTONS_JS)

    def state(self):
        return self.page.evaluate(STATE_JS)

    def quiz(self):
        return self.page.evaluate(QUIZ_JS)

    def village(self):
        return self.page.evaluate(VILLAGE_JS)

    def field(self):
        return self.page.evaluate(FIELD_JS)

    def canvas(self):
        return self.page.evaluate(CANVAS_JS)

    def layout(self):
        return self.page.evaluate(LAYOUT_JS)

    def study(self):
        return self.page.evaluate(STUDY_JS)

    def study_overlap(self):
        return self.page.evaluate(STUDY_OVERLAP_JS)

    def skill(self):
        return self.page.evaluate(SKILL_JS)

    def shot(self, filename):
        path = os.path.join(SHOTS, filename)
        self.page.screenshot(path=path)
        self.note(f"screenshot -> {path}")
        return path

    def find(self, prefix, scene=None):
        for b in self.buttons():
            if not b["visible"]:
                continue
            if prefix in b["label"]:
                if scene is None or b["scene"] == scene:
                    return b
        return None

    def click(self, prefix, scene=None, timeout=6000):
        deadline = time.time() + timeout / 1000
        while time.time() < deadline:
            b = self.find(prefix, scene)
            if b:
                self.page.mouse.click(b["x"], b["y"])
                self.note(f"click '{b['label']}' at ({b['x']:.0f},{b['y']:.0f})")
                return b
            self.page.wait_for_timeout(150)
        raise RuntimeError(f"button not found: {prefix}")

    def wait_scene(self, key, timeout=12000):
        deadline = time.time() + timeout / 1000
        while time.time() < deadline:
            st = self.state()
            if st and key in st["active"]:
                return st
            self.page.wait_for_timeout(150)
        raise RuntimeError(f"scene not active: {key} (state={self.state()})")

    def walk(self, seconds, direction="ArrowRight"):
        self.page.keyboard.down(direction)
        self.page.wait_for_timeout(int(seconds * 1000))
        self.page.keyboard.up(direction)
        self.page.wait_for_timeout(200)


def hold(page, x, y, ms):
    page.mouse.move(x, y)
    page.mouse.down()
    page.wait_for_timeout(ms)
    page.mouse.up()


def battle_round(s: Session, on_skill=None, use_ultimate=True, max_rounds=12):
    """Answers every quiz correctly and attacks until the battle ends."""
    ultimate_used = False
    for i in range(max_rounds):
        q = None
        for _ in range(60):
            q = s.quiz()
            if q and q["phase"] in ("quiz", "skill", "result"):
                break
            s.page.wait_for_timeout(150)
        if not q:
            return False
        if q["phase"] == "result":
            return True
        if q["phase"] == "skill":
            if on_skill is not None:
                on_skill()
                on_skill = None
            gauge = (s.state() or {}).get("player", {}).get("gauge", 0)
            label = "⚔️ 기본 공격"
            if use_ultimate and not ultimate_used and gauge >= 100:
                label = "🔥 필살기"
                ultimate_used = True
                s.note("using ultimate (gauge 100)")
            s.click(label, scene="BattleScene")
            s.page.wait_for_timeout(500)
            continue

        idx = q["options"].index(q["answer"])
        s.note(f"round {i+1}: {q['type']} / {q['prompt']} -> {q['answer']} (enemy {q['enemyHp']}/{q['enemyMaxHp']})")
        s.click(f"{idx + 1}.", scene="BattleScene")

        for _ in range(60):
            q2 = s.quiz()
            if q2 and q2["phase"] in ("skill", "result"):
                break
            if q2 and q2["phase"] == "quiz" and q2["prompt"] != q["prompt"]:
                break
            s.page.wait_for_timeout(150)
        q2 = s.quiz()
        if q2 and q2["phase"] == "result":
            return True
        if q2 and q2["phase"] == "skill":
            if on_skill is not None:
                on_skill()
                on_skill = None
            gauge = (s.state() or {}).get("player", {}).get("gauge", 0)
            label = "⚔️ 기본 공격"
            if use_ultimate and not ultimate_used and gauge >= 100:
                label = "🔥 필살기"
                ultimate_used = True
                s.note("using ultimate (gauge 100)")
            s.click(label, scene="BattleScene")
            s.page.wait_for_timeout(500)
    q = s.quiz()
    return bool(q and q["phase"] == "result")


def wrong_answer_test(s: Session):
    """Deliberately miss one question: monster counters, kanji joins the review list."""
    q = None
    for _ in range(40):
        q = s.quiz()
        if q and q["phase"] == "quiz":
            break
        s.page.wait_for_timeout(150)
    if not q:
        return {"ok": False, "reason": "no quiz"}
    wrong = next((i for i, o in enumerate(q["options"]) if o != q["answer"]), 0)
    before = s.state()
    s.click(f"{wrong + 1}.", scene="BattleScene")
    # wait until a fresh quiz appears (counterattack finished)
    for _ in range(80):
        s.page.wait_for_timeout(150)
        q2 = s.quiz()
        if q2 and q2["phase"] == "quiz" and q2["prompt"] != q["prompt"]:
            break
    after = s.state()
    ok = after["review"] > before["review"] and after["player"]["hp"] < before["player"]["maxHp"]
    s.note(f"wrong answer test: review {before['review']} -> {after['review']}, hp {after['player']['hp']}")
    return {"ok": ok, "review": after["review"], "hp": after["player"]["hp"]}


def study_flow(s: Session, page, results, tag, detail_shot, quiz_shot, quiz_result_shot=None, card="食"):
    """Clicks a kanji card, checks the detail view, passes its quiz, returns to the grid."""
    before = s.state()
    grid = s.study()
    res = {
        "grid_mode": grid["mode"] if grid else None,
        "cards": len(grid["cards"]) if grid else 0,
        "mastery_before": before["mastery"].get(card, 0),
        "exp_before": before["player"]["exp"],
        "level_before": before["player"]["level"],
        "gold_before": before["player"]["gold"],
    }
    s.note(f"[{tag}] study grid: {res}")
    card_btn = s.find(f"KANJI:{card}", scene="VillageScene")
    if not card_btn:
        raise RuntimeError(f"kanji card not found: {card}")
    page.mouse.click(card_btn["x"], card_btn["y"])
    page.wait_for_timeout(600)
    detail = s.study()
    res["detail_mode"] = detail["mode"] if detail else None
    res["detail_kanji"] = detail["kanji"] if detail else None
    res["detail_layout"] = s.study_overlap()
    s.shot(detail_shot)
    s.click("📝 학습 퀴즈 풀기", scene="VillageScene")
    page.wait_for_timeout(500)
    quiz_state = s.study()
    q = quiz_state["quiz"] if quiz_state else None
    res["quiz_mode"] = quiz_state["mode"] if quiz_state else None
    res["quiz"] = (
        {"type": q["type"], "sub": q["sub"], "prompt": q["prompt"], "answer": q["answer"], "options": q["options"]}
        if q
        else None
    )
    res["quiz_layout"] = s.study_overlap()
    s.shot(quiz_shot)
    if not q:
        res["ok"] = False
        return res
    idx = q["options"].index(q["answer"])
    s.click(f"{idx + 1}.", scene="VillageScene")
    page.wait_for_timeout(700)
    after_state = s.state()
    after_study = s.study()
    reward = after_study["reward"] if after_study else None
    res["reward"] = reward
    res["mastery_after"] = after_state["mastery"].get(card, 0)
    res["exp_after"] = after_state["player"]["exp"]
    res["gold_after"] = after_state["player"]["gold"]
    res["level_after"] = after_state["player"]["level"]
    if quiz_result_shot:
        s.shot(quiz_result_shot)

    # Back to the 10-kanji grid: the card must show the new mastery %.
    s.click("📋 목록", scene="VillageScene")
    page.wait_for_timeout(600)
    grid2 = s.study()
    res["grid_after"] = {
        "mode": grid2["mode"] if grid2 else None,
        "card_mastery": next((c["mastery"] for c in grid2["cards"] if c["char"] == card), None) if grid2 else None,
    }
    exp_ok = res["exp_after"] == res["exp_before"] + 12 or res["level_after"] > res["level_before"]
    layout_ok = all(not (lay and lay["overlaps"]) for lay in (res["detail_layout"], res["quiz_layout"]))
    res["ok"] = bool(
        res["grid_mode"] == "grid"
        and res["cards"] >= 4
        and res["detail_mode"] == "detail"
        and res["detail_kanji"] == card
        and res["quiz_mode"] == "quiz"
        and reward
        and reward["correct"]
        and reward["expGained"] == 12
        and reward["goldGained"] == 8
        and res["mastery_after"] == min(100, res["mastery_before"] + 20)
        and exp_ok
        and res["gold_after"] == res["gold_before"] + 8
        and res["grid_after"]["mode"] == "grid"
        and res["grid_after"]["card_mastery"] == res["mastery_after"]
        and layout_ok
    )
    s.note(f"[{tag}] study flow result: ok={res['ok']} reward={reward}")
    return res


def study_review_cycle(s: Session, page, card="食"):
    """Wrong study answer adds the kanji to the review list; mastering it clears it."""
    res = {}
    before = s.state()
    b = s.find(f"KANJI:{card}", scene="VillageScene")
    if not b:
        return {"ok": False, "reason": "card missing"}
    page.mouse.click(b["x"], b["y"])
    page.wait_for_timeout(500)
    s.click("📝 학습 퀴즈 풀기", scene="VillageScene")
    page.wait_for_timeout(450)
    q = s.study()["quiz"]
    wrong = next(i for i, o in enumerate(q["options"]) if o != q["answer"])
    res["wrong_pick"] = q["options"][wrong]
    res["right_answer"] = q["answer"]
    s.click(f"{wrong + 1}.", scene="VillageScene")
    page.wait_for_timeout(700)
    after_wrong = s.state()
    wrong_reward = s.study()["reward"]
    s.shot("kotoba-quest-02-study-wrong.png")
    res["review_before"] = before["review"]
    res["mastery_before"] = before["mastery"].get(card, 0)
    res["review_after_wrong"] = after_wrong["review"]
    res["mastery_after_wrong"] = after_wrong["mastery"].get(card, 0)
    res["wrong_reward"] = wrong_reward

    # Retry and answer correctly: 20% mastery is already on the card from the first pass.
    s.click("🔁", scene="VillageScene")
    page.wait_for_timeout(450)
    q2 = s.study()["quiz"]
    idx = q2["options"].index(q2["answer"])
    s.click(f"{idx + 1}.", scene="VillageScene")
    page.wait_for_timeout(700)
    after_ok = s.state()
    ok_reward = s.study()["reward"]
    res["review_after_mastery"] = after_ok["review"]
    res["mastery_after_mastery"] = after_ok["mastery"].get(card, 0)
    res["review_cleared"] = ok_reward["reviewCleared"] if ok_reward else None
    res["ok"] = bool(
        res["review_after_wrong"] == res["review_before"] + 1
        and res["mastery_after_wrong"] == res["mastery_before"]
        and res["mastery_after_mastery"] >= 40
        and res["review_after_mastery"] == 0
        and res["review_cleared"] == 1
    )
    s.click("📋 목록", scene="VillageScene")
    page.wait_for_timeout(450)
    return res


def study_level_up(s: Session, page, card="水"):
    """A correct study answer that crosses expNext must level the character up."""
    b = s.find(f"KANJI:{card}", scene="VillageScene")
    if not b:
        return {"ok": False, "reason": "card missing"}
    page.mouse.click(b["x"], b["y"])
    page.wait_for_timeout(500)
    s.click("📝 학습 퀴즈 풀기", scene="VillageScene")
    page.wait_for_timeout(450)
    q = s.study()["quiz"]
    idx = q["options"].index(q["answer"])
    s.click(f"{idx + 1}.", scene="VillageScene")
    page.wait_for_timeout(700)
    reward = s.study()["reward"]
    after = s.state()
    s.shot("kotoba-quest-02-study-levelup.png")
    res = {
        "reward": reward,
        "level_after": after["player"]["level"],
        "exp_after": after["player"]["exp"],
        "exp_next": after["player"]["expNext"],
        "ok": bool(reward and reward["levels"] == [2] and after["player"]["level"] == 2),
    }
    s.click("📋 목록", scene="VillageScene")
    page.wait_for_timeout(400)
    return res


def play_desktop(p, browser, errors, results):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.type, m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    s = Session(page, errors, "desktop")
    page.goto(f"http://127.0.0.1:{PORT}/")
    page.wait_for_timeout(2200)
    s.shot("kotoba-quest-00-title.png")

    s.click("모험 시작", scene="BootScene")
    page.wait_for_timeout(400)
    s.shot("kotoba-quest-00b-class.png")
    canvas = s.canvas()
    results["desktop_canvas"] = canvas
    layout = s.layout()
    results["class_select_layout_desktop"] = layout
    s.note(f"desktop canvas: {canvas}")
    s.note(f"class select layout: {layout}")
    results["retina_desktop_ok"] = bool(
        canvas
        and canvas["backing"]["w"] == canvas["css"]["w"] * canvas["dpr"]
        and abs(canvas["camZoom"] - canvas["dpr"]) < 0.001
    )
    results["class_select_no_overlap_desktop"] = bool(
        layout
        and all(c["overlap"] <= 0 for c in layout["cards"])
        and (layout["footerGap"] is None or layout["footerGap"] >= 0)
    )
    s.click("CARD:warrior", scene="BootScene")
    page.wait_for_timeout(250)
    s.click("로 시작", scene="BootScene")
    st = s.wait_scene("VillageScene")
    page.wait_for_timeout(900)
    s.note(f"village entered: {json.dumps(st['player'], ensure_ascii=False)}")
    s.shot("kotoba-quest-01-village.png")
    results["class_select_and_village"] = True

    # --- jump test (Space)
    y0 = s.village()["y"]
    page.keyboard.press("Space")
    page.wait_for_timeout(260)
    y1 = s.village()["y"]
    page.wait_for_timeout(1400)
    y2 = s.village()["y"]
    results["jump"] = {"y0": y0, "apex": y1, "landed": y2, "ok": y1 < y0 - 20 and abs(y2 - y0) < 12}
    s.note(f"jump test: y {y0} -> {y1} -> {y2}")

    # --- walk to the teacher
    s.walk(2.1)
    v = s.village()
    s.note(f"village pos after walk: {v}")
    page.wait_for_timeout(400)
    btn = s.find("📖 한자 학당")
    if not btn:
        s.walk(0.6)
        page.wait_for_timeout(300)
    s.shot("kotoba-quest-01b-village-npc.png")
    s.click("📖 한자 학당", scene="VillageScene")
    page.wait_for_timeout(600)
    s.shot("kotoba-quest-02-study.png")
    results["study_grid_layout_desktop"] = s.study_overlap()
    results["study_flow_desktop"] = study_flow(
        s,
        page,
        results,
        "desktop",
        "kotoba-quest-02-study-detail.png",
        "kotoba-quest-02-study-quiz.png",
        "kotoba-quest-02-study-quiz-result.png",
    )
    results["study_modal"] = bool(results["study_flow_desktop"].get("ok"))
    results["study_review_cycle"] = study_review_cycle(s, page)
    # Seed EXP just below the level threshold so the next correct answer levels up.
    page.evaluate("() => { window.kotobaQuest.characterSystem.data.player.exp = 56; }")
    results["study_level_up"] = study_level_up(s, page)
    s.click("닫기", scene="VillageScene")
    page.wait_for_timeout(400)

    # --- shop
    s.walk(2.0)
    page.wait_for_timeout(400)
    merchant = s.find("🛒 잡화점")
    if not merchant:
        s.walk(0.8)
        page.wait_for_timeout(300)
    s.click("🛒 잡화점", scene="VillageScene")
    page.wait_for_timeout(450)
    s.shot("kotoba-quest-02b-shop.png")
    gold_before = s.state()["player"]["gold"]
    s.click("12 G 구매", scene="VillageScene")
    page.wait_for_timeout(500)
    gold_after = s.state()["player"]["gold"]
    s.note(f"shop purchase: gold {gold_before} -> {gold_after}")
    results["shop_purchase"] = gold_after == gold_before - 12
    s.shot("kotoba-quest-02c-shop-bought.png")
    s.click("닫기", scene="VillageScene")
    page.wait_for_timeout(350)

    # --- walk to the field portal (x ~2600, currently ~1050)
    for _ in range(3):
        s.walk(2.4)
        if s.find("🚪 필드로 이동"):
            break
    page.wait_for_timeout(300)
    s.shot("kotoba-quest-02d-portal.png")
    s.click("🚪 필드로 이동", scene="VillageScene")
    s.wait_scene("FieldScene", 10000)
    page.wait_for_timeout(1200)
    s.shot("kotoba-quest-03-field.png")
    results["portal_to_field"] = True

    # --- walk right into a slime
    for _ in range(6):
        s.walk(1.2)
        st = s.state()
        if "BattleScene" in st["active"]:
            break
    st = s.state()
    s.note(f"after walk into field: {st['active']}")
    if "BattleScene" not in st["active"]:
        raise RuntimeError("battle did not start")
    page.wait_for_timeout(2600)
    s.shot("kotoba-quest-03b-battle-quiz.png")
    q = s.quiz()
    s.note(f"quiz: {q}")
    results["battle_quiz"] = bool(q)

    # --- deliberately miss one question (counterattack + review list)
    results["wrong_answer"] = wrong_answer_test(s)

    # --- answer every quiz correctly, screenshot the skill menu, attack
    def on_skill():
        s.shot("kotoba-quest-03c-battle-skills.png")
        sk = s.skill()
        results["battle_skill_menu"] = sk
        results["mastery_bonus_in_battle"] = bool(sk and "숙련 보너스" in sk.get("bonus", ""))
        s.note(f"skill menu: {sk}")

    ok = battle_round(s, on_skill=on_skill)
    s.note(f"battle finished: {ok}")
    results["battle_victory"] = ok
    page.wait_for_timeout(1000)
    s.shot("kotoba-quest-03d-victory.png")
    st = s.state()
    s.note(f"after battle: {json.dumps(st['player'], ensure_ascii=False)} defeated={st['defeated']}")
    s.click("필드로 돌아가기", scene="BattleScene")
    s.wait_scene("FieldScene", 10000)
    page.wait_for_timeout(900)
    s.shot("kotoba-quest-03e-field-after.png")
    results["return_to_field"] = True
    results["desktop_state"] = s.state()
    results["desktop_console_errors"] = list(errors)

    # --- reload and continue from the save
    page.reload()
    page.wait_for_timeout(2600)
    cont = s.find("이어하기")
    results["save_continue_button"] = bool(cont)
    if cont:
        page.mouse.click(cont["x"], cont["y"])
        st2 = s.wait_scene("VillageScene", 15000)
        page.wait_for_timeout(800)
        results["save_continue"] = st2["player"]["classId"] == "warrior" and st2["player"]["gold"] >= 40
        s.shot("kotoba-quest-03f-continue.png")
    ctx.close()


def play_mobile(p, browser, errors, results):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=3)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(("console", m.type, m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
    s = Session(page, errors, "mobile")
    page.goto(f"http://127.0.0.1:{PORT}/")
    page.wait_for_timeout(2200)
    s.shot("kotoba-quest-04a-mobile-title.png")
    s.click("모험 시작", scene="BootScene")
    page.wait_for_timeout(400)
    s.shot("kotoba-quest-04b-mobile-class.png")
    canvas = s.canvas()
    results["mobile_canvas"] = canvas
    layout = s.layout()
    results["class_select_layout_mobile"] = layout
    s.note(f"mobile canvas: {canvas}")
    s.note(f"class select layout: {layout}")
    results["retina_mobile_ok"] = bool(
        canvas
        and canvas["backing"]["w"] == 390 * canvas["dpr"]
        and canvas["backing"]["h"] == 844 * canvas["dpr"]
        and canvas["css"]["w"] == 390
        and canvas["css"]["h"] == 844
        and abs(canvas["camZoom"] - canvas["dpr"]) < 0.001
    )
    results["class_select_no_overlap_mobile"] = bool(
        layout
        and all(c["overlap"] <= 0 for c in layout["cards"])
        and (layout["footerGap"] is None or layout["footerGap"] >= 0)
    )
    s.click("CARD:mage", scene="BootScene")
    page.wait_for_timeout(250)
    s.click("로 시작", scene="BootScene")
    s.wait_scene("VillageScene")
    page.wait_for_timeout(1000)
    s.shot("kotoba-quest-04-mobile.png")

    # hold the right virtual pad
    right_pad = (390 * 0.115 + 100, 844 - 92)
    hold(page, right_pad[0], right_pad[1], 2300)
    page.wait_for_timeout(300)
    v = s.village()
    s.note(f"mobile village after pad hold: {v}")
    # tap the jump pad
    page.mouse.click(390 - 66, 844 - 96)
    page.wait_for_timeout(200)
    v2 = s.village()
    results["mobile_controls"] = v2["x"] > 300
    s.note(f"mobile after jump: x={v2['x']} y={v2['y']}")

    # approach teacher + context-sensitive button
    if v2["x"] < 690:
        hold(page, right_pad[0], right_pad[1], 900)
    page.wait_for_timeout(300)
    ctx_btn = s.find("한자 학당")
    results["mobile_context_button"] = bool(ctx_btn)
    s.shot("kotoba-quest-04c-mobile-context.png")
    if ctx_btn:
        page.mouse.click(ctx_btn["x"], ctx_btn["y"])
        page.wait_for_timeout(700)
        s.shot("kotoba-quest-04d-mobile-study.png")
        results["study_grid_layout_mobile"] = s.study_overlap()
        results["study_flow_mobile"] = study_flow(
            s,
            page,
            results,
            "mobile",
            "kotoba-quest-04d2-mobile-study-detail.png",
            "kotoba-quest-04d3-mobile-study-quiz.png",
            "kotoba-quest-04d4-mobile-study-quiz-result.png",
        )
        s.click("닫기", scene="VillageScene")
        page.wait_for_timeout(400)

    # continue to portal using the pad (hold long)
    for _ in range(6):
        hold(page, right_pad[0], right_pad[1], 1200)
        if s.find("필드로 이동"):
            break
    page.wait_for_timeout(300)
    field_btn = s.find("필드로 이동")
    if field_btn:
        page.mouse.click(field_btn["x"], field_btn["y"])
    s.wait_scene("FieldScene", 12000)
    page.wait_for_timeout(1000)
    s.shot("kotoba-quest-04e-mobile-field.png")

    for _ in range(8):
        hold(page, right_pad[0], right_pad[1], 1100)
        if "BattleScene" in s.state()["active"]:
            break
    if "BattleScene" in s.state()["active"]:
        page.wait_for_timeout(2200)
        s.shot("kotoba-quest-04f-mobile-battle.png")
        battle_round(s, on_skill=lambda: results.__setitem__("battle_skill_menu_mobile", s.skill()))
        page.wait_for_timeout(1200)
        s.shot("kotoba-quest-04g-mobile-result.png")
        results["mobile_battle"] = True
    else:
        results["mobile_battle"] = False
    results["mobile_state"] = s.state()
    ctx.close()


def main():
    server = Server(("127.0.0.1", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    errors = []
    results = {}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--disable-webgl"])
            play_desktop(p, browser, errors, results)
            play_mobile(p, browser, errors, results)
            browser.close()
    except Exception as exc:  # noqa: BLE001
        results["exception"] = repr(exc)
        import traceback

        traceback.print_exc()
    finally:
        server.shutdown()
    results["console_errors"] = errors
    with open("/workspace/kotoba-quest/scripts/verify-results.json", "w", encoding="utf-8") as fh:
        json.dump(results, fh, ensure_ascii=False, indent=2)
    print("\n=== RESULT ===")
    print(json.dumps(results, ensure_ascii=False, indent=2)[:4000])


if __name__ == "__main__":
    main()
