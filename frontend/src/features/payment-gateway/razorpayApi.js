import api from '../../utils/api';

export const razorpayApi = {
  getMainConfig: () => api.post('/api/razorpay/main-account/get'),
  saveMainConfig: (payload) => api.post('/api/razorpay/main-account/save', payload),
  testMainConnection: () => api.post('/api/razorpay/main-account/test'),

  listHotels: (payload) => api.post('/api/razorpay/hotel/list', payload),
  saveHotelConfig: (payload) => api.post('/api/razorpay/hotel/save', payload),
  testHotelConnection: (guestHouseId) => api.post('/api/razorpay/hotel/test', { guestHouseId }),

  createOrder: (payload) => api.post('/api/razorpay/create-order', payload),
  verifyPayment: (payload) => api.post('/api/razorpay/verify', payload),
  recordFailure: (payload) => api.post('/api/razorpay/payment-failed', payload),
};
