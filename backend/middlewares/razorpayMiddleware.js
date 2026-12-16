import { connectMasterDb } from '../config/dbManager.js';
import tenantSchema from '../models/centralModels/Tenant.js';

/**
 * Verifies that Central Super Admin has enabled `config.online_payment_enabled` for the active tenant.
 */
export const checkOnlinePaymentEnabled = async (req, res, next) => {
  try {
    const dbName = req.tenantDb?.name || req.userInfo?.dbName || process.env.DEFAULT_TENANT_DB || 'guesthouses';
    const master = await connectMasterDb();
    const Tenant = master.models.Tenant || master.model('Tenant', tenantSchema);

    const tenant = await Tenant.findOne({
      $or: [{ dbName }, { tenantId: dbName }],
    });

    if (!tenant?.config?.online_payment_enabled) {
      return res.status(403).json({
        message: 'Online payments are not enabled for this hotel. Contact the Central Super Admin.',
        featureDisabled: true,
      });
    }

    req.tenantRecord = tenant;
    return next();
  } catch (err) {
    console.error('[Razorpay Middleware Error]:', err.message);
    return res.status(500).json({ message: 'Failed to verify online payment access' });
  }
};
