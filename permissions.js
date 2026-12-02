'use strict';
const rules = require('./route-policy.json');

function installPolicy(app, db) {
  const permissions = db.prepare('SELECT permission,value FROM charly_account_permissions WHERE account_id=?');
  const registered = new Set();
  for (const method of ['get', 'post', 'delete', 'patch', 'put']) {
    const register = app[method].bind(app);
    app[method] = function (route, ...handlers) {
      if (!handlers.length) return register(route);
      const key = method.toUpperCase() + ' ' + route;
      const rule = rules[key];
      if (!rule || registered.has(key)) throw Error('Politique HTTP manquante ou dupliquée : ' + key);
      registered.add(key);
      return register(route, (req, res, next) => {
        const actor = req.actor;
        if (!actor) return res.sendStatus(401);
        const grants = Object.fromEntries(permissions.all(actor.id).map(row => [row.permission, row.value]));
        if (rule === 'admin' && actor.role !== 'admin') return res.sendStatus(403);
        if (['export', 'kindle','kindle_inventory'].includes(rule) && !(grants[rule] ?? (actor.role !== 'child'))) return res.sendStatus(403);
        const key = actor.legacy_key;
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        if ([req.query.profile, body.profile].some(value => value !== undefined && value !== key)) return res.sendStatus(403);
        const targetIsBookAuthor = route === '/api/charly/author-unification';
        if (route !== '/api/reading/search' && [req.query.target, targetIsBookAuthor ? undefined : body.target].some(value => value !== undefined && value !== key)) return res.sendStatus(403);
        // Express 5 recalcule req.query à chaque lecture : on le remplace par une copie complétée.
        Object.defineProperty(req, 'query', { value: { ...req.query, profile: key }, writable: true, configurable: true, enumerable: true });
        req.body = body;
        req.body.profile = key;
        req.grants = grants;
        next();
      }, ...handlers.map(require('./http-errors').wrap));
    };
  }
  return () => {
    for (const key of Object.keys(rules)) if (!registered.has(key)) throw Error('Route HTTP absente : ' + key);
  };
}
module.exports = { installPolicy };
