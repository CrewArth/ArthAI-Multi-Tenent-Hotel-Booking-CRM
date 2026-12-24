import { encrypt } from '../utils/encryption.js';
import { isObjectId } from '../utils/isObjectId.js';
import { connectMasterDb, getTenantDb } from '../config/dbManager.js';
import tenantSchema from '../models/centralModels/Tenant.js';
import { recordBookingPayment } from './paymentController.js';

const findGuestHouseByAnyId = async (GuestHouse, id) => {
  if (!GuestHouse || !id) return null;
  const raw = String(id).trim();
  if (!raw) return null;
  return GuestHouse.findOne({
    $or: [
      { guestHouseId: raw },
      ...(isObjectId(raw) ? [{ _id: raw }] : []),
    ],
  }).lean();
};
import {
  decryptRazorpayConfig,
  resolveRazorpayKeys,
  createRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
  extractOrderFields,
  extractPaymentFields,
  buildPaymentGatewaySummary,
} from '../services/razorpay/razorpayService.js';

const maskKey = (val) => {
  if (!val || val.length < 8) return val ? '****' : '';
  return `${val.slice(0, 10)}••••${val.slice(-4)}`;
};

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

    const guestHouse = await findGuestHouseByAnyId(GuestHouse, booking.guestHouseId);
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
      ...extractOrderFields(order),
      keyId,
      keySource: source,
      amount: payAmount,
      amountPaise,
      routedAmountPaise: amountPaise,
      platformRetainedPaise: 0,
      currency: order.currency || 'INR',
      status: 'created',
      transferStatus: 'none',
      notes: {
        invoicePayload: invoice || {},
        keySource: source,
        razorpayOrderNotes: order.notes || {},
      },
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

    const guestHouse = await findGuestHouseByAnyId(GuestHouse, existingTx.guestHouseId);
    const { keyId, keySecret } = resolveRazorpayKeys({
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

    // Fetch rich payment details from Razorpay API (method, vpa, bank, card, acquirer_data, fee, tax, etc.)
    let fetchedPaymentFields = {};
    try {
      const client = createRazorpayClient({ keyId, keySecret });
      const paymentEntity = await client.payments.fetch(razorpay_payment_id);
      fetchedPaymentFields = extractPaymentFields(paymentEntity);
    } catch (fetchErr) {
      console.warn('[Razorpay Fetch Payment Warning]:', fetchErr?.error?.description || fetchErr.message);
    }

    const tx = await GatewayTransaction.findOneAndUpdate(
      { orderId: razorpay_order_id, status: { $ne: 'paid' } },
      {
        $set: {
          ...fetchedPaymentFields,
          status: 'paid',
          orderStatus: 'paid',
          paymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          signatureVerified: true,
          verifiedAt: new Date(),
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
      gatewayData: {
        gatewayTransactionId: tx._id,
        gatewayProvider: 'razorpay',
        razorpayOrderId: tx.orderId,
        razorpayPaymentId: tx.paymentId,
        razorpaySignature: tx.razorpaySignature,
        gatewayMethod: tx.method || null,
        gatewayDetails: buildPaymentGatewaySummary(tx),
      },
    });

    if (ledgerResult.invoice?._id || ledgerResult.payment?._id) {
      if (ledgerResult.invoice?._id) tx.invoiceId = ledgerResult.invoice._id;
      if (ledgerResult.payment?._id) tx.paymentRecordId = ledgerResult.payment._id;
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
 * POST /api/razorpay/payment-failed
 * Records client-side Razorpay checkout failure details (code, description, source, step, reason, payment_id).
 */
export const recordRazorpayFailure = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, error } = req.body || {};
    const orderId = razorpay_order_id || error?.metadata?.order_id;
    const paymentId = razorpay_payment_id || error?.metadata?.payment_id || null;

    if (!orderId) {
      return res.status(400).json({ message: 'order_id is required to record payment failure.' });
    }

    const { GatewayTransaction } = req.tenantModels;
    const tx = await GatewayTransaction.findOneAndUpdate(
      { orderId, status: { $ne: 'paid' } },
      {
        $set: {
          status: 'failed',
          ...(paymentId ? { paymentId } : {}),
          errorCode: error?.code || null,
          errorDescription: error?.description || null,
          errorSource: error?.source || null,
          errorStep: error?.step || null,
          errorReason: error?.reason || null,
          failedAt: new Date(),
        },
      },
      { new: true }
    );

    return res.json({ recorded: Boolean(tx), transaction: tx || null });
  } catch (err) {
    console.error('[Record Razorpay Failure Error]:', err);
    return res.status(500).json({ message: 'Failed to record Razorpay payment failure' });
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
    const eventId = req.headers['x-razorpay-event-id'] || null;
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
    const webhookAudit = {
      lastWebhookEventId: eventId,
      lastWebhookEvent: event || null,
      rawWebhookPayload: eventPayload,
    };
    const webhookEventEntry = { eventId, event: event || null, receivedAt: new Date() };

    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = eventPayload?.payload?.payment?.entity;
      const orderEntity = eventPayload?.payload?.order?.entity;
      const orderId = paymentEntity?.order_id || orderEntity?.id;
      const paymentId = paymentEntity?.id;

      if (orderId) {
        const paymentFields = paymentEntity ? extractPaymentFields(paymentEntity) : {};
        const orderFields = orderEntity
          ? { orderStatus: orderEntity.status || 'paid', orderAttempts: Number(orderEntity.attempts) || 0 }
          : { orderStatus: 'paid' };

        const tx = await GatewayTransaction.findOneAndUpdate(
          { orderId, status: { $ne: 'paid' } },
          {
            $set: {
              ...paymentFields,
              ...orderFields,
              ...webhookAudit,
              status: 'paid',
              paymentId: paymentId || paymentFields.paymentId || null,
              signatureVerified: true,
              verifiedAt: new Date(),
            },
            $push: { webhookEvents: webhookEventEntry },
          },
          { new: true }
        );

        if (tx) {
          const ledgerResult = await recordBookingPayment({
            tenantModels,
            bookingId: tx.bookingId,
            amountPaid: tx.amount,
            paymentMethod: 'Online (Razorpay)',
            invoicePayload: tx.notes?.invoicePayload || {},
            userId: tx.createdBy,
            gatewayData: {
              gatewayTransactionId: tx._id,
              gatewayProvider: 'razorpay',
              razorpayOrderId: tx.orderId,
              razorpayPaymentId: tx.paymentId,
              razorpaySignature: tx.razorpaySignature || null,
              gatewayMethod: tx.method || null,
              gatewayDetails: buildPaymentGatewaySummary(tx),
            },
          }).catch((e) => {
            console.error('[Webhook Ledger Error]:', e);
            return null;
          });

          if (ledgerResult?.invoice?._id || ledgerResult?.payment?._id) {
            if (ledgerResult.invoice?._id) tx.invoiceId = ledgerResult.invoice._id;
            if (ledgerResult.payment?._id) tx.paymentRecordId = ledgerResult.payment._id;
            await tx.save();
          }
        } else {
          // Already marked paid (e.g. via /verify); still enrich webhook audit & payment fields
          await GatewayTransaction.findOneAndUpdate(
            { orderId },
            {
              $set: {
                ...paymentFields,
                ...orderFields,
                ...webhookAudit,
              },
              $push: { webhookEvents: webhookEventEntry },
            }
          );
        }
      }
    } else if (event === 'payment.failed') {
      const paymentEntity = eventPayload?.payload?.payment?.entity;
      const orderId = paymentEntity?.order_id;
      if (orderId) {
        const paymentFields = extractPaymentFields(paymentEntity);
        await GatewayTransaction.findOneAndUpdate(
          { orderId, status: { $ne: 'paid' } },
          {
            $set: {
              ...paymentFields,
              ...webhookAudit,
              status: 'failed',
              failedAt: new Date(),
            },
            $push: { webhookEvents: webhookEventEntry },
          }
        );
      }
    } else if (event === 'refund.created' || event === 'refund.processed' || event === 'payment.refunded') {
      const refundEntity = eventPayload?.payload?.refund?.entity;
      const paymentEntity = eventPayload?.payload?.payment?.entity;
      const paymentId = refundEntity?.payment_id || paymentEntity?.id;
      const orderId = paymentEntity?.order_id;

      if (paymentId || orderId) {
        const existing = await GatewayTransaction.findOne(
          paymentId ? { paymentId } : { orderId }
        );
        if (existing) {
          const refundedPaise = Number(paymentEntity?.amount_refunded ?? refundEntity?.amount ?? existing.amountRefundedPaise ?? 0);
          const isFullRefund = existing.amountPaise > 0 && refundedPaise >= existing.amountPaise;
          await GatewayTransaction.updateOne(
            { _id: existing._id },
            {
              $set: {
                ...(paymentEntity ? extractPaymentFields(paymentEntity) : {}),
                ...webhookAudit,
                refundId: refundEntity?.id || existing.refundId,
                amountRefundedPaise: refundedPaise,
                refundStatus: isFullRefund ? 'full' : (refundedPaise > 0 ? 'partial' : existing.refundStatus),
                refundedAt: new Date(),
                ...(isFullRefund ? { status: 'refunded' } : {}),
              },
              $push: { webhookEvents: webhookEventEntry },
            }
          );
        }
      }
    }

    return res.json({ received: true });
  } catch (err) {
    console.error('[Razorpay Webhook Error]:', err);
    return res.status(500).json({ message: 'Webhook processing failed' });
  }
};
