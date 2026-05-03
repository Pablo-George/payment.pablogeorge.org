# Payment Service

A reusable payment service that multiple apps can redirect to for payment processing. Built with Express, EJS, HTMX, Stripe, and SQLite.

## Features

- Central payment processing for multiple client apps
- Admin dashboard for managing client app configurations
- Custom Stripe payment forms with app branding (logo)
- HMAC-SHA256 request signing to prevent parameter tampering
- Redirect flow: Client App → Payment Service → Client App
- Stripe webhook handling for async payment events
- OAuth2 integration with external auth service for admin dashboard protection

## Architecture

```
┌─────────────────┐     OAuth2      ┌──────────────────┐
│  Admin Service  │ ──────────────> │   Auth Service   │
│                 │                  │   (port 3001)    │
└─────────────────┘                  └──────────────────┘
        │
        │ HMAC-signed requests
        v
┌─────────────────┐
│ Payment Service │
│   (port 3000)  │
└─────────────────┘
        │
        v
┌─────────────────┐
│     Stripe      │
│   (external)    │
└─────────────────┘
```

## Quick Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables in `.env`:**
   ```env
   PORT=3000
   STRIPE_SECRET_KEY=sk_test_xxx
   STRIPE_PUBLISHABLE_KEY=pk_test_xxx
   STRIPE_WEBHOOK_SECRET=whsec_xxx
   AUTH_SERVICE_URL=http://localhost:3001
   AUTH_ISSUER=http://localhost:3001
   AUTH_CLIENT_ID=your-oauth-client-id
   AUTH_CLIENT_SECRET=your-oauth-client-secret
   JWT_SECRET=shared-secret-with-auth-service
   SESSION_SECRET=your_random_string_at_least_32_chars
   NODE_ENV=development
   ```

3. **Start the server:**
   ```bash
   npm start
   ```

## Admin Dashboard

Access at `http://localhost:3000/admin` - you'll be redirected to the auth service for OAuth2 login.

### Managing Apps

1. Click "Add New App"
2. Fill in:
   - **Name**: Display name for the app
   - **Logo URL**: URL to the app's logo (displayed on checkout page)
   - **Return URL Pattern**: Regex pattern to validate return URLs (e.g., `https://app1.com/*`)
3. After creation, you'll get:
   - **App ID**: Used in checkout redirect
   - **API Key**: Used for signing checkout requests

## Client App Integration (Payment Processing)

Client apps integrate with the checkout flow to accept payments from their users.

### Prerequisites

1. Register your app with the Payment Service admin
2. Obtain `app_id` and `api_key`
3. Configure allowed `return_url_pattern` (regex for valid return URLs)

### Authentication: HMAC-SHA256 Signatures

All requests to `/checkout` must be signed using HMAC-SHA256.

#### Required Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `app_id` | string | Your app's public identifier |
| `amount` | integer | Amount in cents (e.g., 2000 = $20.00) |
| `return_url` | string | URL to redirect after payment (must match your registered pattern) |
| `timestamp` | integer | Unix timestamp in seconds (must be within 5 minutes) |
| `signature` | string | HMAC-SHA256 signature of the sorted parameters |

#### Signature Generation

```javascript
const crypto = require('crypto');

function generateSignature(params, apiKey) {
  // 1. Sort parameters alphabetically by key
  const sortedKeys = Object.keys(params).filter(k => k !== 'signature').sort();
  
  // 2. Create parameter string: key1=value1&key2=value2...
  const paramString = sortedKeys.map(key => `${key}=${params[key]}`).join('&');
  
  // 3. Generate HMAC-SHA256
  return crypto.createHmac('sha256', apiKey).update(paramString).digest('hex');
}

// Usage example
const params = {
  app_id: 'your-app-id',
  amount: 2000, // $20.00
  return_url: 'https://yourapp.com/payment/complete',
  timestamp: Math.floor(Date.now() / 1000)
};

const signature = generateSignature(params, 'your-api-key');
```

#### Checkout Flow

```
1. Client App → Build signed URL → Redirect user to Payment Service
2. User → Completes payment on Payment Service
3. Payment Service → Redirects to return_url with result
```

### API Endpoints

#### GET `/checkout`

Initiates a checkout session.

**Query Parameters:**
- `app_id` (required)
- `amount` (required) - in cents
- `return_url` (required)
- `timestamp` (required) - Unix timestamp
- `signature` (required) - HMAC signature

**Success Response:** Renders checkout page

**Error Response:** 403 Forbidden if signature invalid

#### POST `/checkout/confirm` (HTMX)

Confirms and processes the payment.

**Request Body (JSON):**
```json
{
  "app_id": "your-app-id",
  "transaction_id": "uuid-generated-by-checkout-page",
  "payment_method_id": "pm_xxx_from_stripe"
}
```

#### GET `/checkout/success`

Handles successful payments. Redirects to `return_url?transaction_id=xxx&status=success`

#### GET `/checkout/cancel`

Handles cancelled payments. Redirects to `return_url?status=cancel`

### Integration Example (Node.js)

```javascript
const express = require('express');
const crypto = require('crypto');
const app = express();

const APP_ID = process.env.PAYMENT_APP_ID;
const API_KEY = process.env.PAYMENT_API_KEY;
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:3000';

function generateSignature(params) {
  const sortedKeys = Object.keys(params).filter(k => k !== 'signature').sort();
  const paramString = sortedKeys.map(key => `${key}=${params[key]}`).join('&');
  return crypto.createHmac('sha256', API_KEY).update(paramString).digest('hex');
}

app.get('/create-payment', (req, res) => {
  const params = {
    app_id: APP_ID,
    amount: 2000, // $20.00
    return_url: `${req.protocol}://${req.get('host')}/payment/complete`,
    timestamp: Math.floor(Date.now() / 1000)
  };
  
  params.signature = generateSignature(params);
  
  const checkoutUrl = `${PAYMENT_SERVICE_URL}/checkout?${new URLSearchParams(params)}`;
  res.redirect(checkoutUrl);
});

app.get('/payment/complete', (req, res) => {
  const { transaction_id, status } = req.query;
  res.send(`Payment ${status}. Transaction: ${transaction_id}`);
});

app.listen(4000);
```

**Client Environment Variables:**
```env
PAYMENT_SERVICE_URL=http://localhost:3000
PAYMENT_APP_ID=your-app-id
PAYMENT_API_KEY=your-hmac-secret
```

## Admin Service Integration (OAuth2)

Services that need to manage payment apps use OAuth2 to authenticate with the Payment Service.

### OAuth2 Flow

```
1. Unauthenticated request → Payment Service redirects to Auth Service
2. User logs in at Auth Service
3. Auth Service redirects back with authorization code
4. Payment Service exchanges code for access token
5. Subsequent requests use the stored session
```

### Registering an OAuth2 Client

1. Access the Auth Service dashboard: `http://localhost:3001/dashboard`
2. Create a new application:
   - **Name**: Your service name
   - **Redirect URIs**: `http://your-service-domain/admin/callback`
3. Note the `client_id` and `client_secret`

### Auth Middleware Implementation

```javascript
// middleware/auth.js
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
    return res.redirect(
      `${AUTH_SERVICE_URL}/oauth/authorize?` +
      `client_id=${process.env.AUTH_CLIENT_ID}&` +
      `redirect_uri=${encodeURIComponent(redirectUri)}&` +
      `response_type=code&` +
      `scope=openid%20profile%20email&` +
      `state=${Math.random().toString(36).substring(7)}`
    );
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
  res.redirect(
    `${AUTH_SERVICE_URL}/oauth/authorize?` +
    `client_id=${process.env.AUTH_CLIENT_ID}&` +
    `redirect_uri=${encodeURIComponent(redirectUri)}&` +
    `response_type=code&` +
    `scope=openid%20profile%20email&` +
    `state=${Math.random().toString(36).substring(7)}`
  );
};
```

### OAuth2 Callback Handler

```javascript
// In your server.js
const axios = require('axios');

app.use('/admin/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.redirect('/admin');

  try {
    const redirectUri = `${req.protocol}://${req.get('host')}/admin/callback`;
    const tokenResponse = await axios.post(
      `${process.env.AUTH_SERVICE_URL}/oauth/token`,
      {
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: process.env.AUTH_CLIENT_ID,
        client_secret: process.env.AUTH_CLIENT_SECRET
      }
    );

    const { access_token } = tokenResponse.data;
    if (access_token) {
      req.session.accessToken = access_token;
      const userResponse = await axios.get(
        `${process.env.AUTH_SERVICE_URL}/oauth/userinfo`,
        { headers: { Authorization: `Bearer ${access_token}` } }
      );
      req.session.user = userResponse.data;
    }
  } catch (err) {
    console.error('OAuth callback error:', err.message);
  }

  res.redirect('/admin');
});

// Logout route
app.use('/admin/logout', (req, res) => {
  req.session.accessToken = null;
  req.session.user = null;
  res.redirect('/admin');
});
```

### Protecting Routes

```javascript
const authMiddleware = require('./middleware/auth');
app.use('/admin', authMiddleware, adminRouter);
```

**Admin Service Environment Variables:**
```env
AUTH_SERVICE_URL=http://localhost:3001
AUTH_ISSUER=http://localhost:3001
AUTH_CLIENT_ID=your-oauth-client-id
AUTH_CLIENT_SECRET=your-oauth-client-secret
JWT_SECRET=shared-secret-with-auth-service
SESSION_SECRET=your-random-session-secret-at-least-32-chars
```

## Complete API Reference

### Payment Service Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/` | None | Redirects to `/admin` |
| GET | `/checkout` | HMAC | Payment checkout page |
| POST | `/checkout/confirm` | HMAC | Confirm payment (HTMX) |
| GET | `/checkout/success` | HMAC | Payment success handler |
| GET | `/checkout/cancel` | HMAC | Payment cancellation handler |
| GET | `/admin` | OAuth2 | Admin dashboard |
| POST | `/admin/apps` | OAuth2 | Create new client app |
| PUT | `/admin/apps/:app_id` | OAuth2 | Update client app |
| DELETE | `/admin/apps/:app_id` | OAuth2 | Deactivate client app |
| GET | `/admin/apps/new` | OAuth2 | New app form |
| GET | `/admin/apps/:app_id/edit` | OAuth2 | Edit app form |
| POST | `/stripe-webhook` | Stripe Sig | Stripe webhook handler |
| GET | `/admin/callback` | None | OAuth2 callback |
| GET | `/admin/logout` | OAuth2 | Logout |

### Auth Service Endpoints (for reference)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/login` | Login page |
| POST | `/login` | Authenticate user |
| GET | `/oauth/authorize` | OAuth2 authorization endpoint |
| POST | `/oauth/token` | Token endpoint |
| GET | `/oauth/userinfo` | User info endpoint |
| GET | `/dashboard` | Manage OAuth apps |

## Stripe Webhooks

Set up Stripe webhook endpoint:
```
URL: http://your-payment-service/stripe-webhook
Events: payment_intent.succeeded, payment_intent.failed
```

For local development, use the Stripe CLI:
```bash
stripe listen --forward-to localhost:3000/stripe-webhook
```

## Database

SQLite database stored at `data/payment.db` with two tables:
- **apps**: Client app configurations (app_id, api_key, return_url_pattern, active)
- **transactions**: Payment transaction records (transaction_id, app_id, stripe_payment_intent_id)

## Troubleshooting

### "Invalid signature" errors
- Ensure parameters are sorted alphabetically before signing
- Check that `timestamp` is within 5 minutes
- Verify `return_url` matches the registered pattern

### OAuth2 "invalid_grant" errors
- Verify `redirect_uri` matches exactly what was registered
- Check that the authorization code hasn't expired (10 minutes)
- Ensure `client_id` and `client_secret` are correct

### JWT verification failures
- Ensure `JWT_SECRET` matches between Auth Service and your service
- Check that `AUTH_ISSUER` matches the Auth Service URL
- Verify the token hasn't expired

## Integration Checklist

### For Client Apps (Payment Processing)
- [ ] Register app in Payment Service admin (`/admin/apps/new`)
- [ ] Save `app_id` and `api_key`
- [ ] Configure `return_url_pattern` for your domain
- [ ] Implement HMAC signature generation
- [ ] Test checkout flow end-to-end

### For Admin Services (OAuth2)
- [ ] Create OAuth2 client in Auth Service (`/dashboard/apps/new`)
- [ ] Save `client_id` and `client_secret`
- [ ] Add OAuth2 environment variables
- [ ] Implement auth middleware
- [ ] Implement OAuth2 callback handler
- [ ] Protect admin routes with middleware
- [ ] Test login flow end-to-end

---

For detailed integration specifications, see [INTEGRATION.md](./INTEGRATION.md)
