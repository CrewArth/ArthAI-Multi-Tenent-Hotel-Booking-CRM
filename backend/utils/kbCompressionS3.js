import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import zlib from 'zlib';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getTenantS3Client } from './s3TenantClient.js';
import { decrypt } from './encryption.js';

const gzipAsync = promisify(zlib.gzip);
const gunzipAsync = promisify(zlib.gunzip);

const getDesktopPath = () => path.join(os.homedir(), 'Desktop', 'RishabhGuestHouseImages');

const resolveBucketName = (tenantRecord) => {
  const s3Cfg = tenantRecord?.config?.s3 || {};
  return (
    decrypt(s3Cfg.bucket_name || s3Cfg.bucketName) ||
    decrypt(tenantRecord?.config?.s3BucketName) ||
    process.env.AWS_S3_BUCKET ||
    null
  );
};

const resolveS3Config = (tenantRecord) => {
  const s3Cfg = tenantRecord?.config?.s3 || {};
  return {
    key: s3Cfg.key,
    secretKey: s3Cfg.secretKey,
    region: s3Cfg.region || tenantRecord?.config?.s3Region,
    bucket_name: s3Cfg.bucket_name || tenantRecord?.config?.s3BucketName,
  };
};

/**
 * Compresses a file buffer using gzip and uploads it to the tenant's S3 bucket
 * (or local Desktop fallback if S3 is unavailable).
 */
export const uploadCompressedTenantDoc = async (key, rawBuffer, contentType, tenantRecord) => {
  const compressedBuffer = await gzipAsync(rawBuffer);
  const bucketName = resolveBucketName(tenantRecord);
  const s3Config = resolveS3Config(tenantRecord);

  if (bucketName) {
    try {
      const s3Client = getTenantS3Client(s3Config);
      await s3Client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: key,
          Body: compressedBuffer,
          ContentType: contentType || 'application/octet-stream',
          ContentEncoding: 'gzip',
        })
      );
      return {
        s3Key: key,
        s3Bucket: bucketName,
        storageType: 's3',
        compressedSize: compressedBuffer.length,
      };
    } catch (err) {
      console.warn(`[Tenant KB S3 Warning] Failed uploading ${key} (${err.message}). Using local fallback.`);
    }
  }

  const localPath = path.join(getDesktopPath(), key);
  await fs.promises.mkdir(path.dirname(localPath), { recursive: true });
  await fs.promises.writeFile(localPath, compressedBuffer);

  return {
    s3Key: key,
    s3Bucket: 'local',
    storageType: 'local',
    compressedSize: compressedBuffer.length,
  };
};

/**
 * Downloads and decompresses a stored tenant KB document.
 */
export const getCompressedTenantDoc = async (s3Key, storageType = 's3', tenantRecord) => {
  let compressedBuffer;

  if (storageType === 's3') {
    const bucketName = resolveBucketName(tenantRecord);
    if (!bucketName) throw new Error('Tenant S3 bucket not configured');
    const s3Client = getTenantS3Client(resolveS3Config(tenantRecord));
    const response = await s3Client.send(new GetObjectCommand({ Bucket: bucketName, Key: s3Key }));
    const chunks = [];
    for await (const chunk of response.Body) {
      chunks.push(chunk);
    }
    compressedBuffer = Buffer.concat(chunks);
  } else {
    const localPath = path.join(getDesktopPath(), s3Key);
    compressedBuffer = await fs.promises.readFile(localPath);
  }

  return await gunzipAsync(compressedBuffer);
};

/**
 * Deletes a stored tenant KB document from S3 or local fallback.
 */
export const deleteCompressedTenantDoc = async (s3Key, storageType = 's3', tenantRecord) => {
  if (!s3Key) return;

  if (storageType === 's3') {
    const bucketName = resolveBucketName(tenantRecord);
    if (bucketName) {
      const s3Client = getTenantS3Client(resolveS3Config(tenantRecord));
      await s3Client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: s3Key }));
    }
    return;
  }

  const localPath = path.join(getDesktopPath(), s3Key);
  if (fs.existsSync(localPath)) {
    await fs.promises.unlink(localPath);
  }
};
