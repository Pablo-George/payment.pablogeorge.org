const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { v4: uuidv4 } = require('uuid');
const db = require('../config/database');
const validateApp = require('../middleware/validateApp');

const router = express.Router();

router.get('/', validateApp, (req, res) => {
  const { app_id, amount, return_url, client_transaction_id } = req.query;
  const transactionId = uuidv4();

  stripe.paymentIntents.create({
    amount: Math.round(parseFloat(amount) * 100),
    currency: 'usd',
    metadata: { transaction_id: transactionId, app_id }
  }).then(paymentIntent => {
    db.run(`INSERT INTO transactions (transaction_id, app_id, amount, return_url, client_transaction_id, signature, stripe_payment_intent_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [transactionId, app_id, amount, return_url, client_transaction_id || null, req.query.signature, paymentIntent.id],
      (err) => {
        if (err) {
          console.error('DB insert error:', err);
          return res.status(500).send('Database error');
        }

        res.render('checkout/index', {
          app: req.appConfig,
          amount,
          transactionId,
          clientSecret: paymentIntent.client_secret,
          stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY
        });
      });
  }).catch(err => {
    console.error('Stripe error:', err);
    res.status(500).send('Payment initialization failed');
  });
});

router.post('/confirm', express.json(), (req, res) => {
  const { payment_intent_id } = req.body;

  stripe.paymentIntents.confirm(payment_intent_id)
    .then(intent => {
      const status = intent.status === 'succeeded' ? 'completed' : 'failed';
      db.run('UPDATE transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE stripe_payment_intent_id = ?',
        [status, payment_intent_id]);

      res.json({ status, intent });
    })
    .catch(err => {
      console.error('Confirm error:', err);
      res.status(500).json({ error: err.message });
    });
});

router.get('/success', (req, res) => {
  const { transaction_id } = req.query;

  db.get('SELECT * FROM transactions WHERE transaction_id = ?', [transaction_id], (err, tx) => {
    if (err || !tx) return res.status(404).send('Transaction not found');

    db.run('UPDATE transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE transaction_id = ?',
      ['completed', transaction_id]);

    const returnUrl = new URL(tx.return_url);
    returnUrl.searchParams.set('status', 'success');
    returnUrl.searchParams.set('transaction_id', transaction_id);
    if (tx.client_transaction_id) returnUrl.searchParams.set('client_transaction_id', tx.client_transaction_id);
    res.redirect(returnUrl.toString());
  });
});

router.get('/cancel', (req, res) => {
  const { transaction_id } = req.query;

  db.get('SELECT * FROM transactions WHERE transaction_id = ?', [transaction_id], (err, tx) => {
    if (err || !tx) return res.status(404).send('Transaction not found');

    db.run('UPDATE transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE transaction_id = ?',
      ['cancelled', transaction_id]);

    const returnUrl = new URL(tx.return_url);
    returnUrl.searchParams.set('status', 'cancelled');
    returnUrl.searchParams.set('transaction_id', transaction_id);
    res.redirect(returnUrl.toString());
  });
});

module.exports = router;
