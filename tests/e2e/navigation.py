from playwright.sync_api import sync_playwright
import json
B='http://localhost:8099'
res=[]
def ck(name,cond,extra=''):
    res.append((name,bool(cond),extra)); print(('OK  ' if cond else 'FAIL'),name,extra)
def title(pg): return pg.inner_text('#v3PageTitle')
def active(pg): return pg.eval_on_selector_all('.v3-nav.active','e=>e.map(x=>x.dataset.view||x.id)')
def count(pg):
    pg.wait_for_timeout(800); import re; return int(re.search(r'\d+',pg.inner_text('#resultInfo')).group())
with sync_playwright() as p:
    import os
    br=p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
    ctx=br.new_context(viewport={'width':1400,'height':900})
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m: errs.append(m.text) if m.type=='error' and '404' not in m.text else None)
    pg.goto(B+'/'); pg.wait_for_timeout(1200)
    # 1 landing
    ck('landing: tableau de bord ouvert au démarrage', pg.evaluate("document.querySelector('dialog.cr-dialog').open"))
    ck('landing: hash #annee', pg.evaluate('location.hash')=='#annee')
    pg.click('#cr-close'); pg.wait_for_timeout(500)
    ck('fermeture: dialog fermé', not pg.evaluate("document.querySelector('dialog.cr-dialog').open"))
    ck('fermeture: hash nettoyé', pg.evaluate('location.hash')=='', pg.evaluate('location.hash'))
    # v8.2 : sans destination, on arrive sur l'Accueil (rangées) ; « À découvrir » reste à un clic.
    ck('départ: titre = Accueil', title(pg)=='Accueil', title(pg))
    ck('départ: un seul item actif', active(pg)==['accueil'], str(active(pg)))
    pg.click('.v3-nav[data-view=unread]')
    ck('À découvrir: titre', title(pg)=='À découvrir', title(pg))
    n_unread=count(pg)
    # 2 toute la bibliothèque
    pg.click('.v3-nav[data-view=all]'); n_all=count(pg)
    ck('Toute la bibliothèque montre aussi les lus', n_all>n_unread, f'{n_unread}->{n_all}')
    ck('titre Toute la bibliothèque', title(pg)=='Toute la bibliothèque')
    # 3 liseuse
    pg.click('#kindleLibraryTab'); pg.wait_for_timeout(400)
    ck('liseuse: titre correct (pas undefined)', title(pg)=='Livres sur la liseuse', title(pg))
    ck('liseuse: un seul actif', active(pg)==['kindle'], str(active(pg)))
    ck('liseuse: filtres masqués', not pg.is_visible('#v3Toolbar'))
    ck('liseuse: hash', pg.evaluate('location.hash')=='#kindle')
    pg.click('.v3-nav[data-view=bd]'); pg.wait_for_timeout(500)
    ck('quitter liseuse: panneau masqué', not pg.is_visible('#kindleLibraryPanel'))
    ck('quitter liseuse: barre de recherche revenue', pg.is_visible('#search'))
    types=pg.eval_on_selector_all('#library [data-book-id] .chip-type','e=>[...new Set(e.map(x=>x.textContent.trim()))]')
    ck('BD: uniquement des BD', all('BD' in t or 'Bande' in t for t in types) and types, str(types))
    ck('titre BD', title(pg)=='Bandes dessinées')
    # 4 recherche conservée puis effacée en changeant de vue
    pg.fill('#search','Album 2'); pg.wait_for_timeout(700)
    ck('titre mentionne la recherche', '« Album 2 »' in title(pg), title(pg))
    pg.click('.v3-nav[data-view=livre]'); pg.wait_for_timeout(600)
    ck('changer de vue efface la recherche', pg.input_value('#search')=='')
    # 5 historique
    pg.go_back(); pg.wait_for_timeout(700)
    ck('Précédent: retour à la vue BD', active(pg)==['bd'], str(active(pg))+' '+pg.evaluate('location.hash'))
    # 6 série + reset
    pg.click('.v3-nav[data-view=series]'); pg.wait_for_timeout(500)
    ck('séries: tri série', pg.input_value('#sortMode')=='series')
    pg.click('.v3-nav[data-view=livre]'); pg.wait_for_timeout(500)
    ck('quitter séries: tri restauré', pg.input_value('#sortMode')=='added_desc', pg.input_value('#sortMode'))
    # 7 filtres actifs visibles
    pg.click('#v3FiltersToggle'); pg.select_option('#fileFormatFilter','epub'); pg.click('#v3FiltersToggle'); pg.wait_for_timeout(300)
    ck('compteur de filtres sur le bouton', '1' in pg.inner_text('#v3FiltersToggle'), pg.inner_text('#v3FiltersToggle'))
    ck('Réinitialiser visible filtres repliés', pg.is_visible('#reset'))
    pg.click('#reset'); pg.wait_for_timeout(600)
    ck('reset: compteur disparu', pg.inner_text('#v3FiltersToggle').strip()=='⚙ Filtres', pg.inner_text('#v3FiltersToggle'))
    ck('reset: reset masqué à nouveau', not pg.is_visible('#reset'))
    # 8 v8.3 : plus de boutons flottants ; Mes lectures et les outils sont dans la barre latérale
    floating=pg.evaluate("""()=>['.cf-fab','.v8-fab','#charly-ui-trigger','#chTrigger','.cr-trigger'].filter(s=>{const e=document.querySelector(s);return e&&getComputedStyle(e).display!=='none'})""")
    ck('aucun bouton flottant visible', not floating, str(floating))
    ck('Mes lectures dans la barre latérale', pg.is_visible('#v8NavReadings'))
    # v8.1 : en mode Catalogue, les outils sont rangés dans l'espace Gestion
    ck('mode Catalogue : pas d\'entrée Outils', not pg.is_visible('#cuToolsNav'))
    # 9 profil lecteur
    pg.click('#cuProfileBtn'); pg.wait_for_timeout(150)
    ck('menu du lecteur ouvert', pg.is_visible('#cuProfileMenu'))
    pg.click('#profiles button:has-text("JeuneA")'); pg.wait_for_timeout(900)
    ck('menu du lecteur refermé après le choix', not pg.is_visible('#cuProfileMenu'))
    ck('avatar mis à jour', pg.inner_text('#cuProfileName')=='JeuneA', pg.inner_text('#cuProfileName'))
    ck('changer de profil depuis le catalogue n\'ouvre PAS le tableau de bord', not pg.evaluate("document.querySelector('dialog.cr-dialog').open"))
    ck('lecteur: items Toute/À découvrir masqués', not pg.is_visible('.v3-nav[data-view=all]') and not pg.is_visible('.v3-nav[data-view=unread]'))
    ck('lecteur: Outils (admin) masqué', not pg.is_visible('#chTrigger') and not pg.is_visible('#cuToolsNav'))
    pg.click('.v3-nav[data-view=bd]'); pg.wait_for_timeout(700)
    types=pg.eval_on_selector_all('#library [data-book-id] .chip-type','e=>[...new Set(e.map(x=>x.textContent.trim()))]')
    ck('lecteur: « Bandes dessinées » affiche bien des BD', types and all('BD' in t or 'Bande' in t for t in types), str(types))
    ck('lecteur: onglet BD synchronisé', pg.eval_on_selector('#readerTypeTabs button[data-reader-type=bd]','e=>e.classList.contains("active")'))
    pg.click('#readerTypeTabs button[data-reader-type=livre]'); pg.wait_for_timeout(700)
    ck('lecteur: onglet Livres → nav Livres active', active(pg)==['livre'], str(active(pg)))
    # 10 vidéothèque : profil partagé
    pg.goto(B+'/videos.html'); pg.wait_for_timeout(800)
    ck('vidéothèque: profil conservé (JeuneA)', pg.input_value('#profile')=='JeuneA', pg.input_value('#profile'))
    href=pg.eval_on_selector_all('.side a','e=>e.map(a=>a.getAttribute("href"))')
    ck('vidéothèque: liens retour', '/#annee' in href, str(href))
    # 11 lien direct
    pg.goto(B+'/#bd'); pg.wait_for_timeout(1300)
    ck('lien direct #bd: pas de tableau de bord forcé', not pg.evaluate("document.querySelector('dialog.cr-dialog').open"))
    ck('lien direct #bd: vue Livres/BD du profil', active(pg) in (['bd'],), str(active(pg)))
    pg.goto(B+'/#annee'); pg.wait_for_timeout(1300)
    ck('lien direct #annee ouvre le tableau de bord', pg.evaluate("document.querySelector('dialog.cr-dialog').open"))
    ck('erreurs JS', not errs, str(errs[:4]))
    br.close()
bad=[r for r in res if not r[1]]
print('\n%d/%d OK'%(len(res)-len(bad),len(res)))

raise SystemExit(1 if bad else 0)
