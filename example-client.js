/**
 * Example client app integration
 * This shows how app1 would integrate with the payment service
 */

const crypto = require('crypto');

// These would come from your app's configuration
const PAYMENT_SERVICE_URL = 'http://localhost:3000';
const APP_ID = 'your_app_id_here'; // Get this from admin dashboard
const API_KEY = 'your_api_key_here'; // Get this from admin dashboard

/**
 * Generate signed checkout URL
 * Call this when user clicks "Subscribe" or "Pay"
 */
function getCheckoutUrl(amount, clientTransactionId, returnUrl) {
  const timestamp = Date.now().toString();

  // Parameters must include all values that will be validated
  const params = {
    app_id: APP_ID,
    amount: amount,
    return_url: returnUrl,
    client_transaction_id: clientTransactionId,
    timestamp: timestamp
  };

  // Sort parameters alphabetically (excluding signature)
  const sortedParams = Object.keys(params).sort()
    .map(key => `${key}=${params[key]}`)
    .join('&');

  // Create HMAC-SHA256 signature using your API key
  const signature = crypto.createHmac('sha256', API_KEY)
    .update(sortedParams)
    .digest('hex');

  // Build the checkout URL
  const checkoutUrl = new URL(`${PAYMENT_SERVICE_URL}/checkout`);
  Object.entries(params).forEach(([key, val]) => {
    checkoutUrl.searchParams.set(key, val);
  });
  checkoutUrl.searchParams.set('signature', signature);

  return checkoutUrl.toString();
}

/**
 * Express route example for handling the return redirect
 */
function setupReturnRoute(app) {
  app.get('/payment-callback', (req, res) => {
    const { status, transaction_id, client_transaction_id } = req.query;

    console.log('Payment callback received:', {
      status,
      transaction_id,
      client_transaction_id
    });

    if (status === 'success') {
      // TODO: Activate user's subscription, update database, etc.
      res.send(`
        <h1>Payment Successful!</h1>
        <p>Transaction ID: ${transaction_id}</p>
        <p>Thank you for your payment.</p>
      `);
    } else {
      res.send(`
        <h1>Payment Cancelled</h1>
        <p>Your payment was not completed.</p>
      `);
    }
  });
}

/**
 * Example: Redirect user to payment
 */
function handleSubscriptionClick(req, res) {
  const amount = '29.99'; // Amount in dollars
  const clientTransactionId = 'app1_sub_' + Date.now(); // Your internal ID
  const returnUrl = 'https://app1.com/payment-callback';

  const checkoutUrl = getCheckoutUrl(amount, clientTransactionId, returnUrl);

  // Redirect the user
  res.redirect(checkoutUrl);
}

// Export for use in your app
module.exports = {
  getCheckoutUrl,
  setupReturnRoute,
  handleSubscriptionClick
};
