# Live check of the trial against a real server with Claude (spends API credits: about 25 calls).
# Usage: python3 scripts/live_trial.py URL   (needs: pip install playwright && playwright install chromium)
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
        pg.on("pageerror", lambda e: errs.append(str(e)))
        async def settle(t=120):
            for _ in range(t * 2):
                await pg.wait_for_timeout(500)
                if await pg.locator(".dice-bg").count():
                    await pg.wait_for_timeout(1200); await pg.click(".dice-bg >> text=Continue"); continue
                busy = await pg.locator(".thinking, .typing, .line.system.thinking").count()
                if not busy: return
        async def ask(q, btn):
            await pg.fill(".composer textarea", q); await pg.click(f".composer >> text={btn}"); await settle()
        await pg.goto(URL); await pg.wait_for_timeout(2000)
        await pg.click("text=Begin"); await pg.fill("input[type=text]", "Live Trial Test"); await pg.click("text=The Ex-Cop")
        await pg.click("text=Open the office"); await pg.wait_for_timeout(400)
        await pg.click("text=Take the case"); await pg.wait_for_timeout(400)
        await pg.click("text=Talk to Ruth"); await settle()
        await ask("Ruth, I'm on your side. Tell me what happened at the door, and whether you took the pills.", "Say it")
        await pg.click(".convo-head >> text=Leave"); await pg.wait_for_timeout(300)
        await pg.click("text=Start discovery"); await pg.wait_for_timeout(300)
        await pg.click("text=Close discovery"); await pg.wait_for_timeout(300)
        await pg.click("text=Done with motions"); await settle()
        await pg.click("text=Advise going to trial"); await settle()
        await pg.click(".item:has-text('Ruth Vance') >> button"); await pg.click("text=File the witness list"); await pg.wait_for_timeout(400)
        await pg.fill("textarea", "Members of the jury, Ruth Vance is sixty-one. The guard grabbed her collar and yanked her backward. A shoplifting case is not a robbery.")
        await pg.click("text=Deliver the opening"); await settle()
        await pg.click("text=The People call their witnesses"); await pg.wait_for_timeout(400)
        await pg.click("button:has-text('To the stand')"); await settle()
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path=f"{SHOTS}/L1-peopledirect.png")
        print("PEOPLE DIRECT:\n" + (await pg.locator(".lines").inner_text())[:1500])
        await ask("You grabbed her coat collar before she ever touched you, didn't you?", "Ask")
        await pg.click(".convo-head button"); await settle()
        await pg.screenshot(path=f"{SHOTS}/L2-crossfeedback.png")
        await pg.click(".sheet >> text=Close"); await pg.wait_for_timeout(300)
        # Officer Doyle (#5): the People's direct plays first, then the defense waives cross.
        await pg.click("button:has-text('To the stand')"); await settle(); await pg.wait_for_timeout(2500)
        if not await pg.locator(".lines .line").count(): errs.append("#5: no People's direct before waiving")
        await pg.screenshot(path=f"{SHOTS}/12d-doyle-direct.png")
        await pg.click(".convo-head button:has-text('No questions')"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{SHOTS}/12e-people-rest.png", full_page=True)
        await pg.click("text=The defense case"); await pg.wait_for_timeout(300)
        await pg.click(".item:has-text('Ruth Vance') >> text=Call to the stand"); await settle()
        await ask("Isn't it true the guard grabbed you first?", "Ask")
        await ask("Mrs. Vance, tell the jury what happened when you reached the door.", "Ask")
        await pg.screenshot(path=f"{SHOTS}/L3-direct.png")
        print("\nDIRECT:\n" + (await pg.locator(".lines").inner_text())[:2000])
        await pg.click(".convo-head button"); await settle(180)
        await pg.wait_for_timeout(1000)
        await pg.screenshot(path=f"{SHOTS}/L4-testimony.png")
        print("\nTESTIMONY SHEET:\n" + (await pg.locator(".sheet").inner_text())[:2500])
        print("\nERRORS:", errs)
        await b.close()
asyncio.run(main())
# Page errors fail the run. A 404 for api/health is expected offline (no server).
sys.exit(1 if [e for e in ERRS if not e.startswith("console:Failed to load resource")] else 0)
