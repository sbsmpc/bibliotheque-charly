import sys, json
from playwright.sync_api import sync_playwright, expect
import os
# ⚠ Ce test MODIFIE le suivi de lecture : lancez-le sur une COPIE de la base, jamais sur la vraie.
#   PORT=3999 node server.js   (avec data/library.sqlite copiée), puis :
#   BASE=http://localhost:3999 READER=LecteurB ADMIN=Admin CHROME=/usr/bin/google-chrome python3 tests/e2e/reading_v8.py
B = os.environ.get("BASE", "http://localhost:3999")
READER = os.environ.get("READER", "LecteurB"); ADMIN = os.environ.get("ADMIN", "Admin")
errors = []
results = []
def ok(name, cond):
    results.append((name, bool(cond)))
    print(("✔ " if cond else "✘ ") + name)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 1400, "height": 900})
    page = ctx.new_page()
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))
    page.on("pageerror", lambda e: errors.append(str(e)))
    # Profil lecteur + une ancienne envie v7 stockée dans le navigateur
    page.goto(B + "/videos.html")
    first = json.loads(page.evaluate(f"fetch('/api/books?profile={READER}&type=livre&limit=40&readFilter=unread').then(r=>r.text())"))["items"]
    legacy = first[5]
    page.evaluate("(b)=>{localStorage.setItem('calibreProfile','"+READER+"');localStorage.setItem('charly-reading-list:"+READER+"',JSON.stringify([{id:b.id,title:b.title}]))}", legacy)
    page.goto(B + "/#livre")
    page.wait_for_selector("#library [data-book-id] .v8-main", timeout=15000)
    page.wait_for_timeout(800)
    ok("cartes : bouton principal et cœur", page.locator("#library .v8-wish").count() > 3)
    ok("anciennes envies du navigateur importées", page.evaluate("localStorage.getItem('charly-reading-list:"+READER+"')") is None)
    r = json.loads(page.evaluate(f"fetch('/api/me/reading/{legacy['id']}?profile={READER}').then(r=>r.text())"))
    ok("envie importée côté serveur", r["reading"]["status"] == "envie")
    page.screenshot(path="/tmp/charly_01_catalogue.png")

    card = page.locator("#library [data-book-id]").nth(1)
    bid = card.get_attribute("data-book-id")
    card = page.locator(f'#library [data-book-id="{bid}"]')
    card.locator(".v8-wish").click()
    page.wait_for_timeout(500)
    ok("♡ → badge Envie", "Envie" in card.locator(".v8-badge").inner_text())
    ok("notification avec Annuler", page.locator("#v8Toast.v8-show .v8-toast-undo").count() == 1)
    page.locator("#v8Toast .v8-toast-undo").click(); page.wait_for_timeout(500)
    ok("Annuler retire l'envie", card.locator(".v8-badge").is_hidden())

    card.locator(".cover").click()
    page.wait_for_selector(".v8-sheet.v8-open #v8SheetTitle", timeout=8000)
    page.wait_for_timeout(600)
    ok("fiche ouverte au clic sur la couverture", page.locator(".v8-sheet.v8-open").count() == 1)
    page.screenshot(path="/tmp/charly_02_fiche.png")
    page.locator(".v8-seg-btn[data-status=lu]").click()
    ok("Lu → demande la date", page.locator(".v8-finish").count() == 1)
    page.locator(".v8-finish button", has_text="Hier").click()
    page.wait_for_timeout(600)
    ok("date enregistrée (liste des lectures)", page.locator(".v8-reads li").count() == 1)
    page.locator(".v8-appr-btn", has_text="Coup de cœur").click(); page.wait_for_timeout(500)
    ok("appréciation 😍 sélectionnée", page.locator(".v8-appr-btn[aria-pressed=true]", has_text="Coup de cœur").count() == 1)
    page.locator(".v8-note").fill("Génial"); page.locator(".v8-note").blur(); page.wait_for_timeout(500)
    page.screenshot(path="/tmp/charly_03_suivi.png")
    page.locator(".v8-link", has_text="relu").click()
    page.locator(".v8-finish button", has_text="Je ne sais plus").click(); page.wait_for_timeout(500)
    ok("relecture ajoutée (2 lectures)", page.locator(".v8-reads li").count() == 2)
    r = json.loads(page.evaluate(f"fetch('/api/me/reading/{bid}?profile={READER}').then(r=>r.text())"))["reading"]
    ok("serveur : lu, 😍, avis, 2 lectures", r["status"] == "lu" and r["appreciation"] == "adore" and r["comment"] == "Génial" and len(r["reads"]) == 2)
    url_before = page.url
    page.go_back(); page.wait_for_timeout(500)
    ok("Précédent ferme la fiche sans quitter la page", page.locator(".v8-sheet.v8-open").count() == 0 and page.url == url_before)
    ok("« À découvrir » : la carte lue quitte la liste", page.locator(f'#library [data-book-id="{bid}"]').count() == 0)

    # bouton principal de la carte → fiche avec saisie de date
    c2 = page.locator("#library [data-book-id]").nth(2)
    c2.locator(".v8-main").click(); page.wait_for_selector(".v8-sheet.v8-open .v8-finish")
    ok("« Je l'ai lu » ouvre directement la saisie de date", True)
    page.keyboard.press("Escape"); page.wait_for_timeout(400)
    ok("Échap ferme la fiche", page.locator(".v8-sheet.v8-open").count() == 0)

    # Mes lectures
    page.locator("#v8NavReadings").click()
    page.wait_for_selector(".v8-shelf.v8-open .v8-tab", timeout=8000); page.wait_for_timeout(500)
    ok("Mes lectures ouvert (#lectures)", page.url.endswith("#lectures"))
    page.locator(".v8-tab", has_text="Lus").click(); page.wait_for_timeout(400)
    ok("graphique de l'année", page.locator(".v8-chart .v8-bar").count() == 12)
    ok("année en cours alimentée par les lectures v7 (dates rétablies)", int(page.locator(".v8-kpi b").first.inner_text()) > 1)
    page.screenshot(path="/tmp/charly_04_mes_lectures.png")
    page.locator(".v8-chip-link", has_text="Coup de cœur").click(); page.wait_for_timeout(300)
    ok("filtre par appréciation", page.locator(".v8-tile").count() >= 1)
    page.locator(".v8-tab", has_text="Envies").click(); page.wait_for_timeout(300)
    ok("onglet Envies contient l'envie importée", page.locator(".v8-tile", has_text=legacy["title"][:20]).count() == 1)
    page.locator(".v8-tile", has_text=legacy["title"][:20]).locator("button", has_text="Je commence").click(); page.wait_for_timeout(800)
    page.locator(".v8-tab", has_text="En cours").click(); page.wait_for_timeout(300)
    ok("Je commence → En cours", page.locator(".v8-tile", has_text=legacy["title"][:20]).count() == 1)
    page.locator(".v8-tile", has_text=legacy["title"][:20]).locator(".v8-tile-open").click()
    page.wait_for_selector(".v8-sheet.v8-open"); page.wait_for_timeout(500)
    page.locator(".v8-close").click(); page.wait_for_timeout(400)
    ok("fermer la fiche laisse Mes lectures ouvert", page.locator(".v8-shelf.v8-open").count() == 1)
    page.go_back(); page.wait_for_timeout(400)
    ok("Précédent ferme Mes lectures", page.locator(".v8-shelf.v8-open").count() == 0 and not page.url.endswith("#lectures"))
    page.locator("#readFilter").select_option("loved", force=True) if page.locator("#readFilter").is_visible() else page.evaluate("document.getElementById('readFilter').value='loved';document.getElementById('readFilter').dispatchEvent(new Event('change'))")
    page.wait_for_timeout(1200)

    # Mobile
    m = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    mp = m.new_page(); mp.on("pageerror", lambda e: errors.append("mobile: " + str(e)))
    mp.goto(B + "/videos.html"); mp.evaluate("localStorage.setItem('calibreProfile','"+READER+"')")
    mp.goto(B + "/#livre"); mp.wait_for_selector("#library [data-book-id] .v8-main", timeout=15000); mp.wait_for_timeout(600)
    mp.screenshot(path="/tmp/charly_05_mobile_catalogue.png")
    mp.locator("#library [data-book-id]").nth(1).locator(".cover").click(); mp.wait_for_selector(".v8-sheet.v8-open #v8SheetTitle"); mp.wait_for_timeout(600)
    mp.screenshot(path="/tmp/charly_06_mobile_fiche.png")
    mp.keyboard.press("Escape")
    mp.evaluate("CharlyV8.openShelf('lus')"); mp.wait_for_timeout(1000)
    mp.screenshot(path="/tmp/charly_07_mobile_lectures.png")

    # Admin
    ap = ctx.new_page(); ap.on("pageerror", lambda e: errors.append("admin: " + str(e)))
    ap.goto(B + "/videos.html"); ap.evaluate("localStorage.setItem('calibreProfile','"+ADMIN+"')")
    ap.goto(B + "/#livre"); ap.wait_for_selector("#library [data-book-id] .v8-main", timeout=15000); ap.wait_for_timeout(600)
    ap.locator("#library [data-book-id]").first.locator(".cover img, .cover .no-cover").first.click(); ap.wait_for_selector(".v8-sheet.v8-open #v8SheetTitle"); ap.wait_for_timeout(500)
    ok("admin : bouton Modifier la fiche", ap.locator(".v8-admin button", has_text="Modifier").count() == 1)
    ap.keyboard.press("Escape"); ap.wait_for_timeout(300)
    ap.evaluate("CharlyV8.openShelf()"); ap.wait_for_timeout(800)
    ok("admin : accès au suivi de la famille", ap.locator("#v8FamilyBtn").is_visible())
    ap.locator("#v8FamilyBtn").click(); ap.wait_for_timeout(800)
    ok("admin : tableau famille", ap.locator(".cf-dialog[open] .cf-card").count() >= 3)
    ap.screenshot(path="/tmp/charly_08_admin_famille.png")
    br.close()

print("\nErreurs JS :", errors[:10])
print(f"{sum(r for _, r in results)}/{len(results)} vérifications OK")
