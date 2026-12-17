import { z } from 'zod';
export const planShape={
  chain:z.string().trim().min(1).max(100),
  paperSize:z.enum(['A4','B5','B4','A3']).optional(),
  colorMode:z.enum(['mono','color']).optional(),
};
export const receiptShape={
  chain:z.string().trim().min(1).max(100),
  code:z.string().trim().min(1).max(40),
  expiresAtJst:z.string().trim().min(1).max(100).nullable(),
  readiness:z.enum(['ready','processing','unconfirmed']),
  qr:z.object({mimeType:z.enum(['image/png','image/jpeg']),data:z.string().min(1).max(2796204)}).optional(),
  qrUnavailableReason:z.string().trim().min(1).max(300).optional(),
};
export const planSchema=z.object(planShape);
export const receiptSchema=z.object(receiptShape);

export const headlessShape={
  ...planShape,
  file:z.string().min(1).max(4096).describe('Absolute path to the single approved PDF, under the configured upload root'),
  confirmUpload:z.literal(true).describe('The user approved uploading this exact PDF to this provider'),
  acceptTerms:z.literal(true).describe('The user accepted the provider terms and privacy policy'),
};
