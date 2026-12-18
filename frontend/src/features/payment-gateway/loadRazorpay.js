import { razorpayApi } from './razorpayApi';

let razorpayScriptPromise = null;

export const loadRazorpayScript = () => {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }
  return razorpayScriptPromise;
};

/**
 * Creates a Razorpay order on the backend, opens the Razorpay Checkout modal,
 * verifies the HMAC signature on success, and resolves with the verified ledger result.
 */
export const startRazorpayCheckout = async ({
  bookingId,
  amount,
  customer = {},
  siteName = 'Hotel Booking',
  taxesTotal = 0,
  taxBreakdown = [],
  invoice = {},
  note = undefined,
  isOutstanding = false,
}) => {
  const loaded = await loadRazorpayScript();
  if (!loaded) {
    throw new Error('Failed to load Razorpay Checkout SDK. Check your internet connection.');
  }

  const orderRes = await razorpayApi.createOrder({
    bookingId,
    amount,
    invoice,
  });

  const { orderId, amountPaise, currency, keyId } = orderRes.data;

  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: keyId,
      amount: amountPaise,
      currency: currency || 'INR',
      name: siteName,
      description: `Booking Payment #${String(bookingId).slice(-6)}`,
      order_id: orderId,
      prefill: {
        name: customer.name || '',
        email: customer.email || '',
        contact: customer.contact || '',
      },
      theme: { color: '#4f46e5' },
      handler: async (response) => {
        try {
          const verifyRes = await razorpayApi.verifyPayment({
            ...response,
            bookingId,
            taxesTotal,
            taxBreakdown,
            invoice,
            note,
            isOutstanding,
          });
          resolve(verifyRes.data);
        } catch (verifyErr) {
          reject(new Error(verifyErr.response?.data?.message || 'Payment verification failed'));
        }
      },
      modal: {
        ondismiss: () => reject(new Error('Payment cancelled by user')),
      },
    });

    rzp.on('payment.failed', (failResp) => {
      razorpayApi.recordFailure({
        razorpay_order_id: failResp?.error?.metadata?.order_id || orderId,
        razorpay_payment_id: failResp?.error?.metadata?.payment_id || null,
        error: failResp?.error || {},
      }).catch(() => {});
      reject(new Error(failResp?.error?.description || 'Razorpay payment failed'));
    });

    rzp.open();
  });
};
