# Offline playthrough of every phase at phone size (run against `npm run dev` or a built dist/ with no server: MockAgent).
# Usage: python3 scripts/playthrough.py URL   (needs: pip install playwright && playwright install chromium)
# Screenshots go to $SHOTS (default ./shots). Set CHROME to use an installed Chrome instead.
import asyncio, sys, os
from playwright.async_api import async_playwright
URL = sys.argv[1]
ERRS: list = []
SHOTS = os.environ.get("SHOTS", "shots")
os.makedirs(SHOTS, exist_ok=True)
LAUNCH = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"], **LAUNCH)
        pg = await b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        errs = ERRS
        async def dice():
            for _ in range(8):
                await pg.wait_for_timeout(1100)
                if await pg.locator(".dice-bg").count():
                    await pg.click(".dice-bg >> text=Continue")
                else:
                    break
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append("console:"+m.text) if m.type == "error" else None)
        if os.environ.get("MR_ACCESS"):
            await pg.add_init_script("localStorage.setItem('mens-rea:access', '%s')" % os.environ["MR_ACCESS"])
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f"{SHOTS}/01-title.png")
        await pg.click("text=Begin"); await pg.wait_for_timeout(300)
        await pg.fill("input[type=text]", "David Hinkes")
        await pg.click("text=The Ex-Cop")
        await pg.screenshot(path=f"{SHOTS}/02-create.png", full_page=True)
        await pg.click("text=Open the office"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/03-office.png", full_page=True)
        await pg.click("text=Take the case"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/04-intake.png", full_page=True)
        await pg.click("text=Talk to Ruth"); await pg.wait_for_timeout(300)
        for q in ["Tell me what happened at the door.", "Did you take the pills, Ruth?"]:
            await pg.fill(".composer textarea", q); await pg.click(".composer >> text=Say it"); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f"{SHOTS}/05-convo.png")
        await pg.click(".convo-head >> text=Leave"); await pg.wait_for_timeout(300)
        await pg.click("text=Start discovery"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/06-discovery.png", full_page=True)
        await pg.fill("textarea", "Find out who else was working in the store that night."); await pg.click("button:has-text('Do it')"); await pg.wait_for_timeout(700)
        if await pg.locator(".dice-bg").count(): await pg.click(".dice-bg >> text=Continue")
        await pg.screenshot(path=f"{SHOTS}/06b-investigate.png", full_page=True)
        # D43: a records subpoena goes sealed to the court; the judge releases it on a good reason.
        await pg.fill("textarea", "Subpoena the store's camera maintenance log."); await pg.click("button:has-text('Do it')"); await pg.wait_for_timeout(900)
        if await pg.locator(".dice-bg").count(): await pg.click(".dice-bg >> text=Continue")
        if not await pg.locator(".section-title:text-is('Sealed at the court')").count(): errs.append("D43: no sealed records after a subpoena")
        else:
            await pg.fill(".frame:has-text('Ask the judge') textarea", "The log shows whether the aisle 4 camera worked that night. That matters because the footage went missing.")
            await pg.click("button:has-text('Ask the judge to release them')"); await pg.wait_for_timeout(1500)
            await pg.screenshot(path=f"{SHOTS}/06e-release.png", full_page=True)
            if not await pg.locator("text=releases the records").count(): errs.append("D43: records not released")
            await pg.click("text=Back to discovery"); await pg.wait_for_timeout(300)
            if await pg.locator(".section-title:text-is('Sealed at the court')").count(): errs.append("D43: released records still listed as sealed")
        await pg.click(".item:has-text('Ruth Vance') >> text=Talk"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/06c-again.png")
        await pg.click(".earlier summary"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"{SHOTS}/06d-earlier-open.png")
        await pg.click(".earlier summary"); await pg.wait_for_timeout(200)
        await pg.fill(".composer textarea", "Ruth, what did you see at the door?"); await pg.click(".composer >> text=Say it"); await pg.wait_for_timeout(700)
        await pg.click(".convo-head >> text=Leave"); await pg.wait_for_timeout(300)
        await pg.click("nav.tabs >> text=Notes"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/07-board.png")
        await pg.click(".sheet >> text=Close")
        await pg.click("text=Close discovery"); await pg.wait_for_timeout(300)
        await pg.fill(".frame textarea", "Your Honor, the defense moves to suppress Ruth's statement under Miranda and Seibert: Officer Doyle questioned her before warning her.")
        await pg.click("button:has-text('File the motion')"); await pg.wait_for_timeout(2600)
        await pg.screenshot(path=f"{SHOTS}/08-assess.png")
        await dice()
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=f"{SHOTS}/09-motions.png", full_page=True)
        await pg.click("text=Done with motions"); await pg.wait_for_timeout(600)
        await pg.click("text=Advise going to trial"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/10-witnesslist.png", full_page=True)
        await pg.click(".item:has-text('Ruth Vance') >> button"); await pg.wait_for_timeout(200)
        ex = pg.locator(".item.nopic button:has-text('List')")
        if await ex.count(): await ex.first.click()
        await pg.screenshot(path=f"{SHOTS}/10b-exhibits.png", full_page=True)
        await pg.click("text=File the witness list"); await pg.wait_for_timeout(400)
        await pg.fill("textarea", "Ruth Vance is a grandmother who slipped on a wet floor while a guard yanked her collar. That's not robbery.")
        await pg.click("text=Deliver the opening"); await dice()
        await pg.click("text=The People call their witnesses"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/11-trial.png", full_page=True)
        await pg.click("button:has-text('To the stand')"); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=f"{SHOTS}/12a-peopledirect.png")
        for i in range(4):
            await pg.fill(".composer textarea", f"Question {i+1}: isn't it true the floor was wet?"); await pg.click(".composer >> text=Ask"); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f"{SHOTS}/12-cross.png")
        await pg.click(".convo-head button"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/12b-thinking.png")
        await dice(); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f"{SHOTS}/12c-crossfeedback.png")
        await pg.click(".sheet >> text=Close"); await pg.wait_for_timeout(300)
        # Officer Doyle (#5): the People's direct plays first, then the defense waives cross.
        await pg.click("button:has-text('To the stand')"); await pg.wait_for_timeout(2500)
        if not await pg.locator(".lines .line").count(): errs.append("#5: no People's direct before waiving")
        await pg.screenshot(path=f"{SHOTS}/12d-doyle-direct.png")
        await pg.click(".convo-head button:has-text('No questions')"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/12e-people-rest.png", full_page=True)
        await pg.click("text=The defense case"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/13a-defense.png", full_page=True)
        await pg.click(".item:has-text('Ruth Vance') >> text=Call to the stand"); await pg.wait_for_timeout(400)
        await pg.fill(".composer textarea", "Isn't it true the guard grabbed you first?"); await pg.click(".composer >> text=Ask"); await pg.wait_for_timeout(900)
        await pg.fill(".composer textarea", "Tell the jury what happened at the door."); await pg.click(".composer >> text=Ask"); await pg.wait_for_timeout(900)
        await pg.screenshot(path=f"{SHOTS}/13b-direct.png")
        await pg.click(".convo-head button"); await pg.wait_for_timeout(400)
        await dice(); await pg.wait_for_timeout(800)
        await pg.screenshot(path=f"{SHOTS}/13c-testimony.png")
        await pg.screenshot(path=f"{SHOTS}/13d-testimony-full.png", full_page=True)
        await pg.click(".sheet >> text=Close"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/13e-defense-after.png", full_page=True)
        if await pg.locator("text=Offer it").count():  # an exhibit (D39)
            await pg.fill("textarea", "It's the store's own log: the camera worked, so the footage existed and was lost.")
            await pg.click("text=Offer it"); await pg.wait_for_timeout(1600); await dice(); await pg.wait_for_timeout(600)
            await pg.screenshot(path=f"{SHOTS}/13f-exhibit-ruling.png", full_page=True)
            await pg.click("text=Back to the defense case"); await pg.wait_for_timeout(300)
        else:
            errs.append("no exhibit to offer")
        await pg.click("text=The defense rests"); await pg.wait_for_timeout(300)
        await pg.click("summary"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"{SHOTS}/13g-record.png", full_page=True)
        await pg.fill("textarea", "Reasonable doubt: the force came from the guard, the floor was wet, and the footage vanished. Acquit on robbery.")
        await pg.click("text=Deliver the closing"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f"{SHOTS}/13f-closing-objections.png", full_page=True)
        # L34 (#3): reload before the jury goes out. The game must resume with the jury out,
        # never with the closing open to submit again.
        await pg.wait_for_timeout(500)
        await pg.reload(); await pg.wait_for_timeout(1500)
        await pg.click("text=Continue as"); await pg.wait_for_timeout(600)
        if await pg.locator("text=Deliver the closing").count(): errs.append("L34: the closing reopened after a reload")
        if not await pg.locator("text=Your closing is in").count(): errs.append("L34: no deliberation screen after a reload")
        await pg.screenshot(path=f"{SHOTS}/13h-resumed.png", full_page=True)
        await pg.click("button:has-text('The jury retires to deliberate')")
        # L37 (#8): leave for the office and come back before the jury returns, and press the
        # button again. One deliberation, one jury roll, one Verdict document.
        await pg.click("text=Office"); await pg.wait_for_timeout(200)
        await pg.click("text=Back to the case"); await pg.wait_for_timeout(200)
        if await pg.locator("button:has-text('The jury retires to deliberate')").count():
            await pg.click("button:has-text('The jury retires to deliberate')")
        await pg.wait_for_selector(".dice-bg", timeout=10000)
        await dice()
        await pg.wait_for_timeout(2000); await dice()  # a second roll would show here
        saved = await pg.evaluate("""() => { const g = JSON.parse(localStorage.getItem('mens-rea:game') || 'null'); return g && g.progress; }""")
        if not saved: errs.append("L37: no saved progress found")
        else:
            verdicts = [d for d in saved.get("docs", []) if d.get("kind") == "verdict"]
            juries = [d for d in saved.get("log", []) if d.get("label") == "The jury"]
            if len(verdicts) != 1 or len(juries) != 1: errs.append(f"L37: {len(juries)} jury rolls and {len(verdicts)} Verdict documents")
        await pg.screenshot(path=f"{SHOTS}/14-verdict.png", full_page=True)
        await pg.click("nav.tabs >> text=Documents"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/15-docs.png")
        print("ERRORS:", errs)
        await b.close()
asyncio.run(main())
# Page errors fail the run. A 404 for api/health is expected offline (no server).
sys.exit(1 if [e for e in ERRS if not e.startswith("console:Failed to load resource")] else 0)
