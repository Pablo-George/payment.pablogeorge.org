const crypto = require('crypto');
const db = require('../config/database');

module.exports = function validateApp(req, res, next) {
  const { app_id, amount, return_url, client_transaction_id, timestamp, signature } = req.query;

  if (!app_id || !amount || !return_url || !timestamp || !signature) {
    return res.status(400).send('Missing required parameters');
  }

  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  if (parseInt(timestamp) < fiveMinutesAgo) {
    return res.status(403).send('Request timestamp expired');
  }

  db.get('SELECT * FROM apps WHERE app_id = ? AND active = 1', [app_id], (err, app) => {
    if (err || !app) {
      return res.status(403).send('Invalid app_id');
    }

    const returnUrlPattern = new RegExp(app.return_url_pattern.replace('*', '.*'));
    if (!returnUrlPattern.test(return_url)) {
      return res.status(403).send('Invalid return_url');
    }

    const params = { app_id, amount, return_url };
    if (client_transaction_id) params.client_transaction_id = client_transaction_id;
    params.timestamp = timestamp;

    const sortedParams = Object.keys(params).sort().map(key => `${key}=${params[key]}`).join('&');
    const expectedSignature = crypto.createHmac('sha256', app.api_key).update(sortedParams).digest('hex');

    if (signature !== expectedSignature) {
      return res.status(403).send('Invalid signature');
    }

    req.appConfig = app;
    next();
  });
};
