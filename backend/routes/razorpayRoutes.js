import express from 'express';
import { authenticate, authorize } from '../middlewares/auth.js';
import { checkOnlinePaymentEnabled } from '../middlewares/razorpayMiddleware.js';
import {
  getMainAccountConfig,
  saveMainAccountConfig,
  testMainAccountConnection,
  listHotelRazorpayConfigs,
  saveHotelRazorpayConfig,
  testHotelRazorpayConnection,
  createRazorpayOrder,
  verifyRazorpayPayment,
  recordRazorpayFailure,
  handleRazorpayWebhook,
} from '../controller/razorpayController.js';

const router = express.Router();

// Raw-body verified webhooks from Razorpay (org-level or per-hotel)
router.post('/webhook/:tenantId', handleRazorpayWebhook);
router.post('/webhook/:tenantId/:guestHouseId', handleRazorpayWebhook);

// Super Admin Default Organization Account & Per-Hotel Direct Account management
router.post('/main-account/get', authenticate, authorize('SUPER_ADMIN'), checkOnlinePaymentEnabled, getMainAccountConfig);
router.post('/main-account/save', authenticate, authorize('SUPER_ADMIN'), checkOnlinePaymentEnabled, saveMainAccountConfig);
router.post('/main-account/test', authenticate, authorize('SUPER_ADMIN'), checkOnlinePaymentEnabled, testMainAccountConnection);

router.post('/hotel/list', authenticate, authorize('SUPER_ADMIN'), checkOnlinePaymentEnabled, listHotelRazorpayConfigs);
router.post('/hotel/save', authenticate, authorize('SUPER_ADMIN'), checkOnlinePaymentEnabled, saveHotelRazorpayConfig);
router.post('/hotel/test', authenticate, authorize('SUPER_ADMIN'), checkOnlinePaymentEnabled, testHotelRazorpayConnection);

// Authenticated Checkout Order & Verification
router.post('/create-order', authenticate, checkOnlinePaymentEnabled, createRazorpayOrder);
router.post('/verify', authenticate, checkOnlinePaymentEnabled, verifyRazorpayPayment);
router.post('/payment-failed', authenticate, checkOnlinePaymentEnabled, recordRazorpayFailure);

export default router;
