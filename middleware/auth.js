const jwt = require('jsonwebtoken');
const { AUTH_SERVICE_URL, AUTH_ISSUER, JWT_SECRET } = process.env;

function verifyTokenLocally(token) {
  try {
    return jwt.verify(token, JWT_SECRET, { issuer: AUTH_ISSUER });
  } catch (err) {
    return null;
  }
}

module.exports = function authMiddleware(req, res, next) {
  const token = req.session && req.session.accessToken;

  if (!token) {
    const redirectUri = `${req.protocol}://${req.get('host')}/admin/callback`;
    return res.redirect(`${AUTH_SERVICE_URL}/oauth/authorize?client_id=${process.env.AUTH_CLIENT_ID}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20profile%20email&state=${Math.random().toString(36).substring(7)}`);
  }

  if (req.session.user) {
    req.user = req.session.user;
    return next();
  }

  const decoded = verifyTokenLocally(token);
  if (decoded && decoded.type === 'access') {
    req.user = { id: decoded.sub, email: decoded.email };
    req.session.user = req.user;
    return next();
  }

  req.session.accessToken = null;
  req.session.user = null;
  const redirectUri = `${req.protocol}://${req.get('host')}/admin/callback`;
  res.redirect(`${AUTH_SERVICE_URL}/oauth/authorize?client_id=${process.env.AUTH_CLIENT_ID}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20profile%20email&state=${Math.random().toString(36).substring(7)}`);
};
