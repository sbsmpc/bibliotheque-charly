'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {makeFixture,start,secret,pin}=require('../fixtures/alpha2-server');

test('Chromium : connexion, navigation livres/vidéos, changement et retour arrière',async t=>{
  const fixture=await makeFixture();
  let server,browser;
  t.after(async()=>{await browser?.close();await server?.stop();fixture.cleanup();});
  server=await start(fixture);
  browser=await chromium.launch({
    headless:true,
    ...(process.env.CHARLY_CHROMIUM?{executablePath:process.env.CHARLY_CHROMIUM}:{}),
  });
  const context=await browser.newContext();
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  // RC 1 : aucune violation de la politique de sécurité du contenu.
  page.on('console', m => { if (/Content Security Policy|Refused to (execute|load|apply)/.test(m.text())) errors.push('CSP : ' + m.text().slice(0, 160)); });
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.error('Content Security Policy : ' + e.violatedDirective + ' ' + e.blockedURI)));
  async function login(name,value) {
    await page.getByRole('button',{name,exact:true}).click();
    await page.getByLabel('Mot de passe ou PIN').fill(value);
    await Promise.all([page.waitForURL(server.origin+'/'),page.getByRole('button',{name:'Connexion',exact:true}).click()]);
  }
  await page.goto(server.origin+'/');
  assert.match(page.url(),/\/auth\/login$/);
  await login('Jeune',pin);
  await page.getByRole('navigation',{name:'Session Charly'}).getByText('Jeune').waitFor();
  await page.locator('button[data-view=livre]').click();
  await page.getByText('Aventure visible',{exact:true}).filter({visible:true}).first().waitFor();
  assert.equal(await page.getByText('Roman adultes',{exact:true}).count(),0);
  await page.getByText('Aventure visible',{exact:true}).filter({visible:true}).first().click();
  await page.getByRole('heading',{name:'Partage avec la famille'}).waitFor();
  await page.getByLabel('Appréciation',{exact:true}).check();
  const update=page.waitForResponse(response=>response.request().method()==='PUT' && response.url().includes('/api/me/shares/'));
  await page.getByRole('button',{name:'Enregistrer le partage'}).click();
  assert.equal((await update).status(),200);
  const consent=await (await context.request.get(server.origin+'/api/me/shares')).json();
  assert.deepEqual(consent.items,[{bookId:'visible',status:0,rating:1,comment:0}]);
  await page.getByRole('button',{name:'Fermer la fiche'}).click();
  const tab=await context.newPage();
  tab.setDefaultTimeout(8000);
  await tab.goto(server.origin+'/videos.html');
  await tab.getByRole('navigation',{name:'Session Charly'}).getByText('Jeune').waitFor();
  await tab.getByText('tout_public',{exact:true}).filter({visible:true}).first().waitFor();
  assert.equal(await tab.getByText('non_classifie',{exact:true}).count(),0);
  await page.getByRole('link',{name:'Changer de compte'}).click();
  await login('Adulte',secret);
  await tab.bringToFront();
  await tab.getByRole('navigation',{name:'Session Charly'}).getByText('Adulte').waitFor();
  await tab.getByText('non_classifie',{exact:true}).filter({visible:true}).first().waitFor();
  await page.goBack();
  if (new URL(page.url()).pathname==='/') {
    await page.getByRole('navigation',{name:'Session Charly'}).getByText('Adulte').waitFor();
  }
  await tab.getByRole('button',{name:'Déconnexion',exact:true}).click();
  await tab.waitForURL('**/auth/login');
  assert.equal((await context.request.get(server.origin+'/api/auth/me')).status(),401);
  assert.deepEqual(errors,[]);
});
