import dns from 'node:dns'
dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1'])
dns.setDefaultResultOrder('ipv4first')
import dotenv from 'dotenv';
import express from 'express';
import connectDb from './config/db.js';
import path from 'path';
import { fileURLToPath } from 'url';
import indexRoutes from './routes/index.js';
import { resolveTenantContext } from './middlewares/auth.js';

dotenv.config();

const app = express();
app.use(express.json({
  limit: '50mb',
  verify: (req, res, buf) => {
    if (req.originalUrl && req.originalUrl.startsWith('/api/razorpay/webhook')) {
      req.rawBody = buf;
    }
  },
}));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:3006',
].filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Tenant-ID,X-Tenant-Slug,X-Capture-Token,Accept,Origin,X-Requested-With');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

import fs from 'fs';
import os from 'os';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const desktopImagesPath = path.join(os.homedir(), 'Desktop', 'RishabhGuestHouseImages');
if (fs.existsSync(desktopImagesPath)) {
  app.use('/images', express.static(desktopImagesPath));
}
app.use('/images', express.static(path.join(__dirname, 'images')));

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Guest House Booking API' });
});

// Global Tenant Context Resolver Middleware (POPULATES req.tenantModels & req.tenantDb FOR ALL ENDPOINTS)
app.use(resolveTenantContext);

app.use('/api', indexRoutes);

connectDb().catch((err) => console.error('Initial DB connect failed:', err));

if (process.env.VERCEL !== '1') {
  const PORT = process.env.PORT_NUMBER || process.env.PORT || 5006;
  app.listen(PORT, () => {
    console.log(`Server is running on port: ${PORT}`);
  });
}

export default app;