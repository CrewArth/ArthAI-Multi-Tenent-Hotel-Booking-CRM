import crypto from 'crypto';

/**
 * Generates a random secure password containing letters, numbers, and special characters.
 */
export const generateSecurePassword = (length = 12) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  let password = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    password += chars[bytes[i] % chars.length];
  }
  return password;
};

/**
 * Builds a clean lowercase alphanumeric domain label from a tenant slug/name.
 */
const hotelEmailDomain = (value) => String(value || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '')
  .slice(0, 63) || 'hotel';

/**
 * Auto-generates initial Tenant Super Admin credential pair using a hotel-scoped
 * `.in` domain (never reusing the owner's personal email domain like @gmail.com).
 * Hotel Admin and Admin credentials are generated per-hotel in hotel management.
 * @param {string} tenantSlug - e.g. "taj" or "lemon-tree"
 */
export const generateTenantCredentials = (tenantSlug) => {
  const domain = hotelEmailDomain(tenantSlug);

  const superAdminEmail = `superadmin@${domain}.in`;
  const superAdminPassword = generateSecurePassword(12);

  return {
    superAdmin: {
      email: superAdminEmail,
      password: superAdminPassword,
      role: 'SUPER_ADMIN',
    },
  };
};
