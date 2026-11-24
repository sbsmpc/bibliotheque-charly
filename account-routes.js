'use strict';
const { createAccount, configureAccount, retireAccount, tx } = require('./accounts');

module.exports = function mountAccounts(app, db, gate, catalogue) {
  const list = db.prepare('SELECT id,legacy_key,display_name,role,enabled FROM charly_accounts WHERE tombstone=0 ORDER BY display_name');
  const get = db.prepare('SELECT id,legacy_key,display_name,role,enabled FROM charly_accounts WHERE id=? AND tombstone=0');
  const permission = db.prepare(`INSERT INTO charly_account_permissions(account_id,permission,value) VALUES(?,?,?)
    ON CONFLICT(account_id,permission) DO UPDATE SET value=excluded.value`);
  app.get('/api/auth/me',(req,res) => {
    const {id,legacy_key,display_name,role} = req.actor;
    res.json({id,key:legacy_key,name:display_name,role,permissions:{
      ...req.grants, export: Boolean(req.grants.export ?? (role !== 'child')),
      kindle: Boolean(req.grants.kindle ?? (role !== 'child')),
      kindle_inventory: Boolean(req.grants.kindle_inventory ?? (role !== 'child'))
    }});
  });
  app.post('/api/auth/change-secret',gate.changeSecret);
  app.get('/api/charly/profiles',(req,res) => {
    const parse=value=>{try {return JSON.parse(value || '[]');} catch {return [];}};
    const admin = req.actor.role === 'admin';
    res.json({...catalogue(req.actor), profiles:list.all().filter(a => admin || a.enabled).map(a =>
      admin || a.id === req.actor.id
        ? {id:a.id,key:a.legacy_key,name:a.display_name,role:a.role,enabled:Boolean(a.enabled),isAdmin:a.role==='admin',
            ...(() => {
              const row=db.prepare('SELECT birth_date AS birthDate,categories,styles FROM charly_profiles WHERE name=?').get(a.legacy_key);
              return {birthDate:row?.birthDate || '',categories:parse(row?.categories),styles:parse(row?.styles)};
            })(),
            permissions:Object.fromEntries(db.prepare('SELECT permission,value FROM charly_account_permissions WHERE account_id=?').all(a.id).map(p=>[p.permission,Boolean(p.value)]))}
        : {id:a.id,name:a.display_name})});
  });
  const create = (req,res) => {
    try { res.status(201).json({ok:true,id:createAccount(db,req.actor.id,req.body.name,req.body.role)}); }
    catch { res.status(400).json({error:'Compte invalide'}); }
  };
  app.post('/api/charly/profiles',create);
  app.post('/api/admin/accounts',create);
  app.delete('/api/charly/profiles/:name',(req,res) => {
    const a = get.get(req.params.name) || list.all().find(a => a.legacy_key === req.params.name);
    if (!a) return res.sendStatus(404);
    if (a.role === 'admin') return res.sendStatus(403);
    retireAccount(db,req.actor.id,a.id);
    gate.revoke(a.id);
    res.json({ok:true,ratingsPreserved:true});
  });
  app.patch('/api/admin/accounts/:id',(req,res) => {
    const a = get.get(req.params.id);
    if (!a) return res.sendStatus(404);
    const {name,enabled,role,birthDate,categories,styles,permissions} = req.body;
    if (role !== undefined && role !== a.role || enabled === true && !a.enabled || enabled === false && a.role === 'admin') return res.sendStatus(403);
    const options = catalogue(req.actor);
    const arrayOk = (values,allowed) => values === undefined || Array.isArray(values) && values.every(v=>allowed.includes(v));
    const grants = ['export','kindle','kindle_inventory','video_12','video_16'];
    if (!arrayOk(categories,options.categories) || !arrayOk(styles,options.styles) ||
        enabled !== undefined && typeof enabled !== 'boolean' ||
        permissions !== undefined && (!permissions || Array.isArray(permissions) || typeof permissions !== 'object' ||
          Object.entries(permissions).some(([k,v])=>!grants.includes(k)||typeof v!=='boolean'))) return res.sendStatus(400);
    try {
      if (birthDate !== undefined && birthDate !== '') options.validateBirth(birthDate);
      if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length>60)) return res.sendStatus(400);
      // Restriction changes and the display name commit together.
      tx(db,() => {
        if (name !== undefined) db.prepare('UPDATE charly_accounts SET display_name=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(name.trim(),a.id);
        if (enabled === false) db.prepare('UPDATE charly_accounts SET enabled=0 WHERE id=?').run(a.id);
        const old = db.prepare('SELECT * FROM charly_profiles WHERE name=?').get(a.legacy_key);
        db.prepare(`INSERT INTO charly_profiles(name,birth_date,categories,styles,is_admin) VALUES(?,?,?,?,?)
          ON CONFLICT(name) DO UPDATE SET birth_date=excluded.birth_date,categories=excluded.categories,styles=excluded.styles`).run(
          a.legacy_key,birthDate ?? old?.birth_date ?? '',categories === undefined ? old?.categories ?? '[]' : JSON.stringify(categories),
          styles === undefined ? old?.styles ?? '[]' : JSON.stringify(styles),Number(a.role==='admin'));
        for (const [k,v] of Object.entries(permissions || {})) permission.run(a.id,k,Number(v));
      });
      gate.revoke(a.id);
      res.json({ok:true});
    } catch { res.status(400).json({error:'Réglages invalides'}); }
  });
  let configuring = false;
  app.post('/api/admin/accounts/:id/reset-secret',async (req,res) => {
    const a = get.get(req.params.id);
    if (!a) return res.sendStatus(404);
    if (a.role === 'admin') return res.sendStatus(403);
    if (configuring) return res.sendStatus(429);
    configuring = true;
    try {
      const role = req.body.role ?? a.role;
      await configureAccount(db,req.actor.id,a.id,req.body.secret,role);
      gate.revoke(a.id);
      res.json({ok:true});
    } catch { res.status(400).json({error:'Configuration refusée'}); }
    finally { configuring = false; }
  });
};
