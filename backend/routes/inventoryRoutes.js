import express from 'express';
import { authenticate, authorize } from '../middlewares/auth.js';
import {
  addItem,
  updateItem,
  deleteItem,
  approveItemRequest,
  createItemRequest,
  cancelItemRequest,
  directIssueItems,
  getInventoryConfiguration,
  listAvailableItems,
  listHotelInventory,
  listInventory,
  listItemRequests,
  updateInventoryConfiguration,
  listBookingAvailableItems,
  listBookingIssuedItems,
  issueItemsToBooking,
} from '../controller/inventoryController.js';

const router = express.Router();

router.use(authenticate);

router.post('/items/add', authorize('SUPER_ADMIN'), addItem);
router.post('/items/:id/update', authorize('SUPER_ADMIN'), updateItem);
router.post('/items/:id/delete', authorize('SUPER_ADMIN'), deleteItem);
router.post('/config', authorize('SUPER_ADMIN'), getInventoryConfiguration);
router.post('/config/update', authorize('SUPER_ADMIN'), updateInventoryConfiguration);
router.post('/list', authorize('SUPER_ADMIN'), listInventory);
router.post('/requests/list', authorize('SUPER_ADMIN'), listItemRequests);
router.post('/requests/:id/approve', authorize('SUPER_ADMIN'), approveItemRequest);
router.post('/requests/:id/cancel', authorize('SUPER_ADMIN'), cancelItemRequest);

router.post('/hotel/list', authorize('HOTEL_ADMIN'), listHotelInventory);
router.post('/hotel/config', authorize('HOTEL_ADMIN'), getInventoryConfiguration);
router.post('/hotel/available-items', authorize('HOTEL_ADMIN'), listAvailableItems);
router.post('/hotel/requests', authorize('HOTEL_ADMIN'), createItemRequest);
router.post('/hotel/direct-issue', authorize('HOTEL_ADMIN'), directIssueItems);

// Booking mid-stay supplies (deducted from hotel inventory & linked to bookingId)
router.post('/booking/available-items', authorize('ADMIN', 'HOTEL_ADMIN', 'SUPER_ADMIN'), listBookingAvailableItems);
router.post('/booking/items/list', authorize('ADMIN', 'HOTEL_ADMIN', 'SUPER_ADMIN'), listBookingIssuedItems);
router.post('/booking/items/issue', authorize('ADMIN', 'HOTEL_ADMIN', 'SUPER_ADMIN'), issueItemsToBooking);

export default router;
