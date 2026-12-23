import dns from 'node:dns'
dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1'])
dns.setDefaultResultOrder('ipv4first')
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { connectCentralDb } from './config/db.js';
import indexRoutes from './routes/index.js';

import fs from 'fs';
import path from 'path';
import os from 'os';

dotenv.config();

const app = express();

const desktopImagesPath = path.join(os.homedir(), 'Desktop', 'RishabhGuestHouseImages');
if (fs.existsSync(desktopImagesPath)) {
  app.use('/images', express.static(desktopImagesPath));
}

app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
}));

app.options('*', cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'sa_backend Control Plane API' });
});

app.use('/api/v1', indexRoutes);

connectCentralDb().catch((err) => console.error('[sa_backend] Initial DB connect error:', err));

const PORT = process.env.PORT || 5005;
app.listen(PORT, () => {
  console.log(`[sa_backend] Control Plane Server running on port: ${PORT}`);
});

export default app;
