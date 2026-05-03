require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const path = require('path');
const axios = require('axios');
const expressLayouts = require('express-ejs-layouts');
const db = require('./config/database');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');

app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false
}));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/admin/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) {
    return res.redirect('/admin');
  }

  try {
    const redirectUri = `${req.protocol}://${req.get('host')}/admin/callback`;
    const tokenResponse = await axios.post(`${process.env.AUTH_SERVICE_URL}/oauth/token`, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: process.env.AUTH_CLIENT_ID,
      client_secret: process.env.AUTH_CLIENT_SECRET
    });

    const { access_token } = tokenResponse.data;
    if (access_token) {
      req.session.accessToken = access_token;
      const userResponse = await axios.get(`${process.env.AUTH_SERVICE_URL}/oauth/userinfo`, {
        headers: { Authorization: `Bearer ${access_token}` }
      });
      req.session.user = userResponse.data;
    }
  } catch (err) {
    console.error('OAuth callback error:', err.message);
  }

  res.redirect('/admin');
});

app.use('/admin/logout', (req, res) => {
  req.session.accessToken = null;
  req.session.user = null;
  res.redirect('/admin');
});

const authMiddleware = require('./middleware/auth');
const checkoutRouter = require('./routes/checkout');
const adminRouter = require('./routes/admin');
const webhookRouter = require('./routes/webhook');

app.use('/checkout', checkoutRouter);
app.use('/admin', authMiddleware, adminRouter);
app.use('/stripe-webhook', express.raw({ type: 'application/json' }), webhookRouter);

app.get('/', (req, res) => {
  res.redirect('/admin');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Payment service running on port ${PORT}`);
});
