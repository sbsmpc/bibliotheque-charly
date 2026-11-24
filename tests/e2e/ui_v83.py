# Charly v8.3 — nouvelle interface (coque, menus, palette, ambiances, mobile), sur le vrai serveur.
# Ce test change l'ambiance d'un profil puis la remet en « claire » : lancez-le de préférence sur une COPIE de la base.
#   PORT=3999 node server.js   (avec une copie de data/library.sqlite), puis :
#   BASE=http://localhost:3999 READER=JeuneA ADMIN=Admin python3 tests/e2e/ui_v83.py
import os
from playwright.sync_api import sync_playwright
B=os.environ.get("BASE","http://localhost:3999"); READER=os.environ.get("READER","JeuneA"); ADMIN=os.environ.get("ADMIN","Admin"); QUERY=os.environ.get("QUERY","tolkien")
res=[];errs=[]
def ok(n,c,extra=''): res.append((n,bool(c))); print(("✔ " if c else "✘ ")+n+(f"  [{extra}]" if extra and not c else ''))
def fresh(pg, who, path="/"):
    pg.goto(B+"/videos.html"); pg.evaluate("p=>localStorage.setItem('calibreProfile',p)",who)
    pg.goto(B+path); pg.wait_for_timeout(2200)
with sync_playwright() as p:
    br=p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
    pg=br.new_page(viewport={"width":1440,"height":900})
    pg.on("pageerror",lambda e:errs.append(str(e)))
    fresh(pg, ADMIN, "/#livre")
    # Coque
    ok("aucun bouton flottant", not pg.evaluate("""['.cf-fab','.v8-fab','#charly-ui-trigger','#chTrigger','.cr-trigger'].some(s=>{const e=document.querySelector(s);return e&&getComputedStyle(e).display!=='none'})"""))
    ok("recherche dans la barre supérieure", pg.is_visible(".cu-topbar #search"))
    ok("Mon année rangée dans « Mon espace »", pg.evaluate("!!document.querySelector('#cuPersonalNav .cr-side-entry')"))
    ok("polices embarquées chargées", pg.evaluate("document.fonts.check('600 16px Gelasio') && document.fonts.check('16px \"DM Sans\"')"))
    # Cartes : marque-page = Envie, sur la couverture
    card=pg.locator("#library [data-book-id]").first
    ok("le bouton Envie est sur la couverture", card.locator(".cover .v8-wish.cu-ribbon").count()==1)
    ok("mode Catalogue : pas de menu de gestion sur les cartes", not card.locator(".cu-card-menu-btn").is_visible())
    # Menu du lecteur
    pg.click("#cuProfileBtn"); pg.wait_for_timeout(150)
    ok("menu du lecteur : profils et réglages d'affichage", pg.is_visible("#profiles .profile") and pg.is_visible("#charly-theme"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
    ok("menu du lecteur : Échap le ferme", not pg.is_visible("#cuProfileMenu"))
    # Palette de commandes
    pg.keyboard.press("Control+k"); pg.wait_for_timeout(200)
    ok("Ctrl K ouvre la palette", pg.evaluate("document.querySelector('.cu-palette').open"))
    pg.keyboard.type("mes lec"); pg.wait_for_timeout(250)
    items=pg.eval_on_selector_all(".cu-palette-item","e=>e.map(x=>x.textContent.trim())")
    ok("palette : « Mes lectures » proposé", any("Mes lectures" in i for i in items), str(items[:4]))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
    pg.keyboard.press("Control+k"); pg.wait_for_timeout(150); pg.keyboard.type(QUERY); pg.wait_for_timeout(900)
    books=pg.locator(".cu-palette-item img, .cu-palette-item .cu-pal-nocover").count()
    ok("palette : recherche de livres", books>0, str(books))
    if books:
        pg.locator(".cu-palette-item:has(img), .cu-palette-item:has(.cu-pal-nocover)").first.click(); pg.wait_for_timeout(1200)
        ok("palette : un livre ouvre sa fiche", pg.locator(".v8-sheet.v8-open").count()==1)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    # Ambiance
    pg.click("#cuThemeBtn"); pg.wait_for_timeout(500)
    ok("ambiance sombre", pg.evaluate("document.documentElement.dataset.charlytheme")=="sombre")
    ok("les modules v8 suivent l'ambiance", pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--v8-bg').trim()!=='' && getComputedStyle(document.body).backgroundColor!=='rgb(255, 255, 255)'"))
    pg.reload(); pg.wait_for_timeout(1500)
    ok("ambiance conservée au rechargement", pg.evaluate("document.documentElement.dataset.charlytheme")=="sombre")
    pg.click("#cuThemeBtn"); pg.wait_for_timeout(500)
    ok("retour en ambiance claire", pg.evaluate("document.documentElement.dataset.charlytheme")=="clair")
    # Gestion
    pg.click("#v81Switch button[data-mode=gestion]"); pg.wait_for_timeout(1500)
    ok("Gestion s'ouvre depuis l'interrupteur", pg.locator("#v81Gestion.v81-open").count()==1)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    # Mobile (lecteur)
    m=br.new_page(viewport={"width":390,"height":844}); m.on("pageerror",lambda e:errs.append(str(e)))
    fresh(m, READER, "/#accueil")
    ok("mobile : barre latérale repliée", m.evaluate("document.getElementById('cuSidebar').getBoundingClientRect().right<=0"))
    ok("mobile : barre d'onglets", m.is_visible(".cu-tabbar"))
    m.click("#cuMenuBtn"); m.wait_for_timeout(400)
    ok("mobile : le menu ouvre le tiroir", m.evaluate("document.getElementById('cuSidebar').getBoundingClientRect().left>=0"))
    m.click(".v3-nav[data-view=bd]"); m.wait_for_timeout(1200)
    ok("mobile : choisir une vue referme le tiroir", not m.evaluate("document.body.classList.contains('cu-nav-open')"))
    ok("mobile : onglet BD actif", m.eval_on_selector(".cu-tabbar","e=>e.querySelector('.active')?.textContent.trim()")=="BD")
    m.locator(".cu-tabbar button:has-text('Mes lectures')").click(); m.wait_for_timeout(1200)
    ok("mobile : l'onglet Mes lectures ouvre la page", m.locator(".v8-shelf.v8-open").count()==1)
    ok("erreurs JS", not errs, str(errs[:3]))
    br.close()
bad=[r for r in res if not r[1]]
print(f"\n{len(res)-len(bad)}/{len(res)} vérifications OK")

raise SystemExit(1 if bad else 0)
