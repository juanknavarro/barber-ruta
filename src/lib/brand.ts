export type LicenseMode = 'SAAS' | 'DEDICATED';

export const LICENSE_MODE: LicenseMode =
  process.env.NEXT_PUBLIC_LICENSE_MODE?.toUpperCase() === 'DEDICATED'
    ? 'DEDICATED'
    : 'SAAS';

export const APP_NAME: string =
  process.env.NEXT_PUBLIC_APP_NAME?.trim() || 'BarberRuta';

export const IS_DEDICATED_LICENSE = LICENSE_MODE === 'DEDICATED';
