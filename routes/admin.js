const express = require('express');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const db = require('../config/database');

const router = express.Router();

router.get('/', (req, res) => {
  db.all('SELECT * FROM apps ORDER BY created_at DESC', [], (err, apps) => {
    if (err) {
      console.error(err);
      return res.status(500).send('Database error');
    }
    res.render('admin/dashboard', { apps });
  });
});

router.post('/apps', (req, res) => {
  const { name, logo_url, return_url_pattern } = req.body;

  const app_id = uuidv4().substring(0, 8);
  const api_key = crypto.randomBytes(32).toString('hex');

  db.run('INSERT INTO apps (app_id, name, logo_url, return_url_pattern, api_key) VALUES (?, ?, ?, ?, ?)',
    [app_id, name, logo_url, return_url_pattern, api_key], function(err) {
      if (err) {
        console.error(err);
        return res.status(500).send('Database error');
      }
      db.get('SELECT * FROM apps WHERE id = ?', [this.lastID], (err, app) => {
        res.render('admin/partials/app-row', { app });
      });
    });
});

router.put('/apps/:app_id', (req, res) => {
  const { name, logo_url, return_url_pattern, active } = req.body;

  db.run('UPDATE apps SET name = ?, logo_url = ?, return_url_pattern = ?, active = ?, updated_at = CURRENT_TIMESTAMP WHERE app_id = ?',
    [name, logo_url, return_url_pattern, active ? 1 : 0, req.params.app_id], function(err) {
      if (err) {
        console.error(err);
        return res.status(500).send('Database error');
      }
      db.get('SELECT * FROM apps WHERE app_id = ?', [req.params.app_id], (err, app) => {
        res.render('admin/partials/app-row', { app });
      });
    });
});

router.delete('/apps/:app_id', (req, res) => {
  db.run('UPDATE apps SET active = 0, updated_at = CURRENT_TIMESTAMP WHERE app_id = ?', [req.params.app_id], (err) => {
    if (err) {
      console.error(err);
      return res.status(500).send('Database error');
    }
    res.send('');
  });
});

router.get('/apps/new', (req, res) => {
  res.render('admin/app-form', { app: null });
});

router.get('/apps/:app_id/edit', (req, res) => {
  db.get('SELECT * FROM apps WHERE app_id = ?', [req.params.app_id], (err, app) => {
    if (err || !app) return res.status(404).send('App not found');
    res.render('admin/app-form', { app });
  });
});

module.exports = router;
