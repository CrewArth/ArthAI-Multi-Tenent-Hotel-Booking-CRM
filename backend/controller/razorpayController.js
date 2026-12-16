import { encrypt } from '../utils/encryption.js';
import { connectMasterDb, getTenantDb } from '../config/dbManager.js';
import tenantSchema from '../models/centralModels/Tenant.js';
import { recordBookingPayment } from './paymentController.js';
import {
  decryptRazorpayConfig,
  resolveRazorpayKeys,
  createRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from '../services/razorpay/razorpayService.js';

const maskKey = (val) => {
  if (!val || val.length < 8) return val ? '****' : '';
  return `${val.slice(0, 10)}••••${val.slice(-4)}`;
};

/**
 * POST /api/razorpay/main-account/get
 */
export const getMainAccountConfig = async (req, res) => {
  try {
    const { keyId, keySecret, webhookSecret } = decryptRazorpayConfig(req.tenantRecord?.config?.razorpay);
    const tenantId = req.tenantRecord?.tenantId || req.tenantDb?.name;
    return res.json({
      isConfigured: Boolean(keyId && keySecret),
      maskedKeyId: maskKey(keyId),
      hasKeySecret: Boolean(keySecret),
      hasWebhookSecret: Boolean(webhookSecret),
      webhookPath: `/api/razorpay/webhook/${tenantId}`,
    });
  } catch (err) {
    console.error('[Razorpay Main Config Get Error]:', err);
    return res.status(500).json({ message: 'Failed to load Razorpay configuration' });
  }
};

/**
 * POST /api/razorpay/main-account/save
 */
export const saveMainAccountConfig = async (req, res) => {
  try {
    const { keyId, keySecret, webhookSecret } = req.body || {};
    const existing = decryptRazorpayConfig(req.tenantRecord?.config?.razorpay);

    const finalKeyId = keyId?.trim() || existing.keyId;
    const finalKeySecret = keySecret?.trim() || existing.keySecret;
    const finalWebhookSecret = webhookSecret !== undefined ? webhookSecret.trim() : existing.webhookSecret;

    if (!finalKeyId || !finalKeySecret) {
      return res.status(400).json({ message: 'Razorpay Key ID and Key Secret are required.' });
    }
    if (!finalKeyId.startsWith('rzp_test_') && !finalKeyId.startsWith('rzp_live_')) {
      return res.status(400).json({ message: 'Key ID must start with rzp_test_ or rzp_live_.' });
    }

    req.tenantRecord.config = req.tenantRecord.config || {};
    req.tenantRecord.config.razorpay = {
      keyId: encrypt(finalKeyId),
      keySecret: encrypt(finalKeySecret),
      webhookSecret: finalWebhookSecret ? encrypt(finalWebhookSecret) : null,
      routeEnabled: false,
    };
    req.tenantRecord.markModified('config');
    await req.tenantRecord.save();

    return res.json({
      message: 'Default Razorpay account saved successfully.',
      maskedKeyId: maskKey(finalKeyId),
      hasWebhookSecret: Boolean(finalWebhookSecret),
    });
  } catch (err) {
    console.error('[Razorpay Main Config Save Error]:', err);
    return res.status(500).json({ message: 'Failed to save default Razorpay account' });
  }
};

/**
 * POST /api/razorpay/main-account/test
 */
export const testMainAccountConnection = async (req, res) => {
  try {
    const { keyId, keySecret } = decryptRazorpayConfig(req.tenantRecord?.config?.razorpay);
    const client = createRazorpayClient({ keyId, keySecret });
    await client.orders.all({ count: 1 });
    return res.json({ ok: true, message: 'Default Razorpay account connection verified.' });
  } catch (err) {
    console.error('[Razorpay Test Connection Error]:', err);
    return res.status(400).json({
      ok: false,
      message: err?.error?.description || err.message || 'Razorpay connection failed',
    });
  }
};

/**
 * POST /api/razorpay/hotel/list
 * Paginated list of sub-hotels and their direct Razorpay configuration status.
 */
export const listHotelRazorpayConfigs = async (req, res) => {
  try {
    const { GuestHouse } = req.tenantModels;
    const page = Math.max(1, parseInt(req.body?.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.body?.limit, 10) || 10));
    const search = String(req.body?.search || '').trim();
    const tenantId = req.tenantRecord?.tenantId || req.tenantDb?.name;

    const filter = {};
    if (search) {
      filter.$or = [
        { guestHouseName: { $regex: search, $options: 'i' } },
        { guestHouseId: { $regex: search, $options: 'i' } },
      ];
    }

    const [hotelsRaw, total] = await Promise.all([
      GuestHouse.find(filter)
        .select('guestHouseId guestHouseName location razorpay')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      GuestHouse.countDocuments(filter),
    ]);

    const hotels = hotelsRaw.map((h) => {
      const dec = decryptRazorpayConfig(h.razorpay);
      return {
        guestHouseId: h.guestHouseId,
        guestHouseName: h.guestHouseName,
        location: h.location,
        razorpay: {
          enabled: Boolean(h.razorpay?.enabled),
          isConfigured: Boolean(dec.keyId && dec.keySecret),
          maskedKeyId: maskKey(dec.keyId),
          hasWebhookSecret: Boolean(dec.webhookSecret),
          webhookPath: `/api/razorpay/webhook/${tenantId}/${h.guestHouseId}`,
        },
      };
    });

    return res.json({
      hotels,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error('[Hotel Razorpay List Error]:', err);
    return res.status(500).json({ message: 'Failed to list hotel payment accounts' });
  }
};

/**
 * POST /api/razorpay/hotel/save
 */
export const saveHotelRazorpayConfig = async (req, res) => {
  try {
    const { guestHouseId, enabled, keyId, keySecret, webhookSecret } = req.body || {};
    if (!guestHouseId) return res.status(400).json({ message: 'guestHouseId is required.' });

    const { GuestHouse } = req.tenantModels;
    const guestHouse = await GuestHouse.findOne({ guestHouseId });
    if (!guestHouse) return res.status(404).json({ message: 'Sub-hotel not found.' });

    const existing = decryptRazorpayConfig(guestHouse.razorpay);
    const finalKeyId = keyId?.trim() || existing.keyId;
    const finalKeySecret = keySecret?.trim() || existing.keySecret;
    const finalWebhookSecret = webhookSecret !== undefined ? webhookSecret.trim() : existing.webhookSecret;
    const nextEnabled = enabled !== undefined ? Boolean(enabled) : Boolean(guestHouse.razorpay?.enabled);

    if (nextEnabled && (!finalKeyId || !finalKeySecret)) {
      return res.status(400).json({ message: 'Key ID and Key Secret are required when enabling hotel Razorpay.' });
    }
    if (finalKeyId && !finalKeyId.startsWith('rzp_test_') && !finalKeyId.startsWith('rzp_live_')) {
      return res.status(400).json({ message: 'Key ID must start with rzp_test_ or rzp_live_.' });
    }

    guestHouse.razorpay = {
      enabled: nextEnabled,
      keyId: finalKeyId ? encrypt(finalKeyId) : null,
      keySecret: finalKeySecret ? encrypt(finalKeySecret) : null,
      webhookSecret: finalWebhookSecret ? encrypt(finalWebhookSecret) : null,
    };
    await guestHouse.save();

    return res.json({
      message: `Razorpay settings saved for ${guestHouse.guestHouseName}.`,
      maskedKeyId: maskKey(finalKeyId),
      enabled: guestHouse.razorpay.enabled,
    });
  } catch (err) {
    console.error('[Hotel Razorpay Save Error]:', err);
    return res.status(500).json({ message: 'Failed to save hotel Razorpay settings' });
  }
};

/**
 * POST /api/razorpay/hotel/test
 */
export const testHotelRazorpayConnection = async (req, res) => {
  try {
    const { guestHouseId } = req.body || {};
    if (!guestHouseId) return res.status(400).json({ message: 'guestHouseId is required.' });

    const { GuestHouse } = req.tenantModels;
    const guestHouse = await GuestHouse.findOne({ guestHouseId }).lean();
    if (!guestHouse) return res.status(404).json({ message: 'Sub-hotel not found.' });

    const { keyId, keySecret } = decryptRazorpayConfig(guestHouse.razorpay);
    const client = createRazorpayClient({ keyId, keySecret });
    await client.orders.all({ count: 1 });

    return res.json({ ok: true, message: `${guestHouse.guestHouseName} Razorpay connection verified.` });
  } catch (err) {
    console.error('[Hotel Razorpay Test Error]:', err);
    return res.status(400).json({
      ok: false,
      message: err?.error?.description || err.message || 'Hotel Razorpay connection failed',
    });
  }
};

/**
 * POST /api/razorpay/create-order
 */
export const createRazorpayOrder = async (req, res) => {
  try {
    const { bookingId, amount, invoice } = req.body || {};
    if (!bookingId || !amount || Number(amount) <= 0) {
      return res.status(400).json({ message: 'Valid bookingId and positive amount are required.' });
    }

    const { Booking, GuestHouse, Invoice, GatewayTransaction } = req.tenantModels;
    const booking = await Booking.findById(bookingId).lean();
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });

    const existingInvoice = await Invoice.findOne({ bookingId }).sort({ createdAt: 1 }).lean();
    const payAmount = Number(amount);
    if (existingInvoice) {
      const outstanding = Number(existingInvoice.outstandingAmount ?? existingInvoice.invoiceData?.outstandingBalance ?? 0);
      if (outstanding > 0 && payAmount > outstanding + 1) {
        return res.status(400).json({ message: `Amount exceeds outstanding balance of ₹${outstanding}.` });
      }
    }

    const guestHouse = await GuestHouse.findOne({ guestHouseId: booking.guestHouseId }).lean();
    const { keyId, keySecret, source } = resolveRazorpayKeys({
      tenantRecord: req.tenantRecord,
      guestHouse,
    });
    const client = createRazorpayClient({ keyId, keySecret });

    const amountPaise = Math.round(payAmount * 100);
    const order = await client.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `bk_${String(bookingId).slice(-16)}_${Date.now().toString().slice(-6)}`,
      notes: {
        bookingId: String(bookingId),
        guestHouseId: String(booking.guestHouseId),
        tenantId: String(req.tenantRecord.tenantId),
        keySource: source,
      },
    });

    await GatewayTransaction.create({
      bookingId,
      guestHouseId: booking.guestHouseId,
      invoiceId: existingInvoice?._id || null,
      orderId: order.id,
      amount: payAmount,
      amountPaise,
      routedAmountPaise: amountPaise,
      platformRetainedPaise: 0,
      currency: 'INR',
      status: 'created',
      transferStatus: 'none',
      notes: { invoicePayload: invoice || {}, keySource: source },
      createdBy: req.user?._id || null,
    });

    return res.status(201).json({
      orderId: order.id,
      amountPaise,
      currency: 'INR',
      keyId,
      keySource: source,
    });
  } catch (err) {
    console.error('[Create Razorpay Order Error]:', err);
    return res.status(500).json({ message: err?.error?.description || err.message || 'Failed to create Razorpay order' });
  }
};

/**
 * POST /api/razorpay/verify
 */
export const verifyRazorpayPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      bookingId,
      taxesTotal,
      taxBreakdown,
      invoice,
      note,
      isOutstanding,
    } = req.body || {};

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing Razorpay verification parameters.' });
    }

    const { GatewayTransaction, GuestHouse } = req.tenantModels;
    const existingTx = await GatewayTransaction.findOne({ orderId: razorpay_order_id }).lean();
    if (!existingTx) {
      return res.status(404).json({ message: 'Order transaction record not found.' });
    }

    const guestHouse = await GuestHouse.findOne({ guestHouseId: existingTx.guestHouseId }).lean();
    const { keySecret } = resolveRazorpayKeys({
      tenantRecord: req.tenantRecord,
      guestHouse,
    });

    const isValid = verifyPaymentSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      keySecret,
    });

    if (!isValid) {
      return res.status(400).json({ message: 'Invalid Razorpay payment signature.' });
    }

    const tx = await GatewayTransaction.findOneAndUpdate(
      { orderId: razorpay_order_id, status: { $ne: 'paid' } },
      {
        $set: {
          status: 'paid',
          paymentId: razorpay_payment_id,
          signatureVerified: true,
        },
      },
      { new: true }
    );

    if (!tx) {
      return res.json({ verified: true, alreadyRecorded: true, transaction: existingTx });
    }

    const ledgerResult = await recordBookingPayment({
      tenantModels: req.tenantModels,
      bookingId: bookingId || tx.bookingId,
      amountPaid: tx.amount,
      paymentMethod: 'Online (Razorpay)',
      taxesTotal: Number(taxesTotal) || 0,
      taxBreakdown: taxBreakdown || [],
      userId: req.user?._id || tx.createdBy,
      invoicePayload: invoice || tx.notes?.invoicePayload || {},
      note,
      isOutstanding: Boolean(isOutstanding),
    });

    if (ledgerResult.invoice?._id) {
      tx.invoiceId = ledgerResult.invoice._id;
      await tx.save();
    }

    return res.json({
      verified: true,
      transaction: tx,
      ...ledgerResult,
    });
  } catch (err) {
    console.error('[Verify Razorpay Payment Error]:', err);
    return res.status(500).json({ message: err.message || 'Payment verification failed' });
  }
};

/**
 * POST /api/razorpay/webhook/:tenantId
 * POST /api/razorpay/webhook/:tenantId/:guestHouseId
 */
export const handleRazorpayWebhook = async (req, res) => {
  try {
    const { tenantId, guestHouseId } = req.params;
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});

    const master = await connectMasterDb();
    const Tenant = master.models.Tenant || master.model('Tenant', tenantSchema);
    const tenant = await Tenant.findOne({
      $or: [{ tenantId: String(tenantId).toLowerCase() }, { dbName: tenantId }],
    }).lean();

    if (!tenant) return res.status(404).json({ message: 'Tenant not found' });

    const tenantDb = await getTenantDb(tenant.dbName);
    const tenantModels = tenantDb.models;
    const { GatewayTransaction, GuestHouse } = tenantModels;

    let webhookSecret = null;
    if (guestHouseId) {
      const gh = await GuestHouse.findOne({ guestHouseId }).lean();
      webhookSecret = decryptRazorpayConfig(gh?.razorpay).webhookSecret;
    }
    if (!webhookSecret) {
      webhookSecret = decryptRazorpayConfig(tenant?.config?.razorpay).webhookSecret;
    }

    if (!webhookSecret) {
      return res.status(400).json({ message: 'Webhook secret not configured' });
    }

    if (!verifyWebhookSignature({ rawBody, signature, webhookSecret })) {
      return res.status(400).json({ message: 'Invalid webhook signature' });
    }

    const eventPayload = typeof req.body === 'object' ? req.body : JSON.parse(rawBody);
    const event = eventPayload?.event;

    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = eventPayload?.payload?.payment?.entity;
      const orderId = paymentEntity?.order_id || eventPayload?.payload?.order?.entity?.id;
      const paymentId = paymentEntity?.id;

      if (orderId) {
        const tx = await GatewayTransaction.findOneAndUpdate(
          { orderId, status: { $ne: 'paid' } },
          { $set: { status: 'paid', paymentId: paymentId || null, signatureVerified: true } },
          { new: true }
        );
        if (tx) {
          await recordBookingPayment({
            tenantModels,
            bookingId: tx.bookingId,
            amountPaid: tx.amount,
            paymentMethod: 'Online (Razorpay)',
            invoicePayload: tx.notes?.invoicePayload || {},
            userId: tx.createdBy,
          }).catch((e) => console.error('[Webhook Ledger Error]:', e));
        }
      }
    }

    return res.json({ received: true });
  } catch (err) {
    console.error('[Razorpay Webhook Error]:', err);
    return res.status(500).json({ message: 'Webhook processing failed' });
  }
};
