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
        async def answer(choice, shot):
            # The People object; the player withdraws or stands by the claims (D34).
            btn = pg.locator(f".objections button:has-text('{choice}')")
            for _ in range(20):
                if await btn.count():
                    await pg.screenshot(path=f"{SHOTS}/{shot}.png", full_page=True)
                    await btn.first.click(); await pg.wait_for_timeout(300)
                    return
                await pg.wait_for_timeout(250)
            errs.append(f"no objection to answer at {shot}")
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
        await pg.click("button:has-text('File the motion')")
        await answer("Stand by", "08a-objection"); await dice()
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f"{SHOTS}/08-assess.png")
        await dice()
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=f"{SHOTS}/09-motions.png", full_page=True)
        await pg.click("text=Done with motions"); await pg.wait_for_timeout(600)
        await pg.click("text=Advise going to trial"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/10-witnesslist.png", full_page=True)
        await pg.click(".item:has-text('Ruth Vance') >> button"); await pg.wait_for_timeout(200)
        await pg.click("text=File the witness list"); await pg.wait_for_timeout(400)
        await pg.fill("textarea", "Ruth Vance is a grandmother who slipped on a wet floor while a guard yanked her collar. That's not robbery.")
        await pg.click("text=Deliver the opening"); await dice()
        await pg.click("text=The People call their witnesses"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/11-trial.png", full_page=True)
        await pg.click(".item:has-text('Dale Briggs') >> text=Take the stand"); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=f"{SHOTS}/12a-peopledirect.png")
        for i in range(4):
            await pg.fill(".composer textarea", f"Question {i+1}: isn't it true the floor was wet?"); await pg.click(".composer >> text=Ask"); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f"{SHOTS}/12-cross.png")
        await pg.click(".convo-head button"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/12b-thinking.png")
        await answer("Withdraw", "12d-cross-objection")
        await dice(); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f"{SHOTS}/12c-crossfeedback.png")
        await pg.click(".sheet >> text=Close"); await pg.wait_for_timeout(300)
        await pg.click("text=The People rest"); await pg.wait_for_timeout(300)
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
        await pg.click("text=The defense rests"); await pg.wait_for_timeout(300)
        await pg.fill("textarea", "Reasonable doubt: the force came from the guard, the floor was wet, and the footage vanished. Acquit on robbery.")
        await pg.click("text=Deliver the closing")
        await answer("Stand by", "13g-closing-answer"); await dice(); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f"{SHOTS}/13f-closing-objections.png", full_page=True)
        if await pg.locator("text=The jury retires to deliberate").count():
            await pg.click("button:has-text('The jury retires to deliberate')")
        await pg.wait_for_selector(".dice-bg", timeout=10000)
        await dice()
        await pg.screenshot(path=f"{SHOTS}/14-verdict.png", full_page=True)
        await pg.click("nav.tabs >> text=Documents"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{SHOTS}/15-docs.png")
        print("ERRORS:", errs)
        await b.close()
asyncio.run(main())
# Page errors fail the run. A 404 for api/health is expected offline (no server).
sys.exit(1 if [e for e in ERRS if not e.startswith("console:Failed to load resource")] else 0)
