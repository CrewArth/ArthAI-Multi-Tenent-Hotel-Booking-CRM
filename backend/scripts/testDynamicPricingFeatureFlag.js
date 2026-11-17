import mongoose from 'mongoose';
import guestHouseSchema from '../models/tenantModels/GuestHouse.js';
import Configuration from '../models/Configuration.js';

const runTest = async () => {
  console.log('🧪 Testing Dynamic Pricing Feature Flag Schema and Logic...');

  // 1. Verify guestHouseSchema has dynamicPricing field
  const dynamicPricingPath = guestHouseSchema.path('dynamicPricing');
  if (!dynamicPricingPath) {
    throw new Error('❌ guestHouseSchema missing dynamicPricing field!');
  }
  if (dynamicPricingPath.instance !== 'Boolean') {
    throw new Error('❌ dynamicPricing field in guestHouseSchema is not a Boolean!');
  }
  console.log('✅ 1. GuestHouse schema has dynamicPricing field with Boolean type.');

  // 2. Verify default value is false
  if (dynamicPricingPath.defaultValue !== false) {
    throw new Error(`❌ dynamicPricing default value should be false, got ${dynamicPricingPath.defaultValue}`);
  }
  console.log('✅ 2. Default value for dynamicPricing is false.');

  // 3. Verify Configuration model has dynamicRoomPrice
  const configDynamicPath = Configuration.schema.path('dynamicRoomPrice');
  if (!configDynamicPath) {
    throw new Error('❌ Configuration missing dynamicRoomPrice field!');
  }
  console.log('✅ 3. Configuration schema has dynamicRoomPrice field.');

  console.log('\n🎉 ALL DYNAMIC PRICING FEATURE FLAG SCHEMA TESTS PASSED!');
};

runTest()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
