"""Live check of the deployed KOTOBA QUEST on GitHub Pages at 390x844 @3x.

Opens the public URL with touch emulation, plays Class -> Village -> 한자 학당 card
-> detail -> study quiz (verifying mastery/EXP/gold) -> Field -> Battle (skill menu
shows the mastery bonus) -> victory, and saves the required screenshots.
"""
import json
import sys

sys.path.insert(0, "/workspace/kotoba-quest/scripts")

import verify  # noqa: E402  (shares the JS probes, Session and battle helpers)
from playwright.sync_api import sync_playwright  # noqa: E402

LIVE = "https://kangbitna90.github.io/kotoba-quest/"
RESULTS = "/workspace/kotoba-quest/scripts/live-verify-results.json"


def main():
    errors = []
    results = {}
    console = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-webgl"])
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=True,
            device_scale_factor=3,
        )
        page = ctx.new_page()
        page.on(
            "console",
            lambda m: (console.append((m.type, m.text)), errors.append(("console", m.type, m.text)))
            if m.type == "error"
            else None,
        )
        page.on("pageerror", lambda e: errors.append(("pageerror", str(e))))
        s = verify.Session(page, errors, "live")

        page.goto(LIVE, wait_until="load")
        page.wait_for_timeout(2600)
        results["url"] = page.url
        s.shot("kotoba-quest-live-00-title.png")

        s.click("모험 시작", scene="BootScene")
        page.wait_for_timeout(500)
        canvas = s.canvas()
        results["canvas"] = canvas
        results["retina_ok"] = bool(
            canvas
            and canvas["backing"]["w"] == 390 * canvas["dpr"]
            and canvas["backing"]["h"] == 844 * canvas["dpr"]
            and canvas["css"] == {"w": 390, "h": 844}
            and abs(canvas["camZoom"] - canvas["dpr"]) < 0.001
        )
        s.click("CARD:warrior", scene="BootScene")
        page.wait_for_timeout(300)
        s.click("로 시작", scene="BootScene")
        s.wait_scene("VillageScene")
        page.wait_for_timeout(1200)
        s.shot("kotoba-quest-live-01-village.png")

        # Walk to the teacher with the keyboard, then use the on-screen prompt.
        for _ in range(8):
            if s.find("📖 한자 학당"):
                break
            s.walk(0.7)
        page.wait_for_timeout(300)
        results["teacher_prompt"] = bool(s.find("📖 한자 학당"))
        s.click("📖 한자 학당", scene="VillageScene")
        page.wait_for_timeout(700)
        s.shot("kotoba-quest-live-02-study-grid.png")
        results["study_grid_layout"] = s.study_overlap()

        results["study"] = verify.study_flow(
            s,
            page,
            results,
            "live",
            "kotoba-quest-study-detail.png",
            "kotoba-quest-study-quiz.png",
            "kotoba-quest-study-quiz-result.png",
        )
        s.click("닫기", scene="VillageScene")
        page.wait_for_timeout(400)

        # Portal -> field -> slime -> battle
        for _ in range(12):
            if s.find("필드로 이동"):
                break
            s.walk(1.0)
        page.wait_for_timeout(300)
        results["portal_prompt"] = bool(s.find("필드로 이동"))
        s.click("필드로 이동", scene="VillageScene")
        s.wait_scene("FieldScene", 12000)
        page.wait_for_timeout(1000)
        s.shot("kotoba-quest-live-03-field.png")

        for _ in range(10):
            if "BattleScene" in s.state()["active"]:
                break
            s.walk(1.0)
        in_battle = "BattleScene" in s.state()["active"]
        results["battle_started"] = in_battle
        if in_battle:
            page.wait_for_timeout(2400)

            def on_skill():
                sk = s.skill()
                results["skill_menu"] = sk
                results["mastery_bonus_in_battle"] = bool(sk and "숙련 보너스" in sk.get("bonus", ""))
                s.shot("kotoba-quest-live-04-battle-skill.png")

            results["battle_victory"] = verify.battle_round(s, on_skill=on_skill)
            page.wait_for_timeout(900)
            s.shot("kotoba-quest-live-05-victory.png")
            s.click("필드로 돌아가기", scene="BattleScene")
            s.wait_scene("FieldScene", 12000)
            page.wait_for_timeout(900)
            s.shot("kotoba-quest-live-06-field-return.png")
            results["return_to_field"] = True
        results["final_state"] = s.state()
        ctx.close()
        browser.close()

    results["console_errors"] = errors
    results["console_log_count"] = len(console)
    study = results.get("study") or {}
    results["summary"] = {
        "retina_390x844_3x": results.get("retina_ok"),
        "study_grid_tap_detail_quiz": bool(study.get("ok")),
        "mastery_gain": [study.get("mastery_before"), study.get("mastery_after")],
        "exp_gain": [study.get("exp_before"), study.get("exp_after")],
        "gold_gain": [study.get("gold_before"), study.get("gold_after")],
        "battle_started": results.get("battle_started"),
        "mastery_bonus_in_battle": results.get("mastery_bonus_in_battle"),
        "battle_victory": results.get("battle_victory"),
        "console_page_errors": len(errors),
    }
    with open(RESULTS, "w", encoding="utf-8") as fh:
        json.dump(results, fh, ensure_ascii=False, indent=2)
    print(json.dumps(results["summary"], ensure_ascii=False, indent=1))
    print("study:", json.dumps({k: study.get(k) for k in ("quiz", "reward", "grid_after")}, ensure_ascii=False))
    print("skill:", json.dumps(results.get("skill_menu"), ensure_ascii=False))
    print("errors:", errors)


if __name__ == "__main__":
    main()
