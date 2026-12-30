import { createHash, createHmac, randomBytes } from 'node:crypto';

export type MediaProvider = 'r2' | 's3' | 'cloudinary';

export const ALLOWED_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/webm',
] as const;

export type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number];

export interface SignMediaInput {
  uid: string;
  fileName: string;
  contentType: AllowedContentType;
  expiresIn: number;
}

export interface SignedMedia {
  provider: MediaProvider;
  mode: 'presigned-put' | 'cloudinary-signed' | 'hmac-local';
  key: string;
  uploadUrl: string | null;
  method: 'PUT' | 'POST';
  headers: Record<string, string>;
  publicUrl: string;
  expiresIn: number;
  expiresAt: string;
  signature: string;
  signatureAlgorithm: 'AWS4-HMAC-SHA256' | 'HMAC-SHA256';
  cloudinary?: {
    cloudName: string;
    apiKey: string;
    timestamp: number;
    publicId: string;
    signature: string;
    signatureAlgorithm: 'sha256';
  };
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacSha256(key: string | Buffer, value: string): string {
  return createHmac('sha256', key).update(value, 'utf8').digest('hex');
}

/** RFC 3986 URI encoding as required by AWS SigV4. */
function awsUriEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeKeyPath(key: string): string {
  return key
    .split('/')
    .map((segment) => awsUriEncode(segment))
    .join('/');
}

function extensionFor(contentType: AllowedContentType): string {
  const map: Record<AllowedContentType, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/webm': 'weba',
  };
  return map[contentType];
}

function sanitizeBaseName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return cleaned || 'media';
}

/** HMAC-SHA256 signature binding key + ContentType + expiry. */
export function signUploadBinding(params: {
  secret: string;
  method: string;
  key: string;
  contentType: string;
  expiresAt: string;
}): string {
  const canonical = [
    params.method.toUpperCase(),
    params.key,
    params.contentType,
    params.expiresAt,
  ].join('\n');
  return hmacSha256(params.secret, canonical);
}

function buildAwsPresignedPut(params: {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  key: string;
  contentType: string;
  expiresIn: number;
  now: Date;
}): string {
  const endpointUrl = new URL(params.endpoint);
  const host = endpointUrl.host;
  const canonicalUri = `/${awsUriEncode(params.bucket)}/${encodeKeyPath(params.key)}`;

  const amzDate = params.now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${params.region}/s3/aws4_request`;

  const queryEntries: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${params.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(params.expiresIn)],
    ['X-Amz-SignedHeaders', 'content-type;host'],
  ];
  const canonicalQuery = queryEntries
    .map(([k, v]) => `${awsUriEncode(k)}=${awsUriEncode(v)}`)
    .sort()
    .join('&');

  // Content-Type is part of SignedHeaders, binding the presigned PUT to one MIME type.
  const canonicalHeaders = `content-type:${params.contentType.trim().toLowerCase()}\nhost:${host}\n`;
  const signedHeaders = 'content-type;host';
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = createHmac('sha256', `AWS4${params.secretAccessKey}`)
    .update(dateStamp)
    .digest();
  const kRegion = createHmac('sha256', kDate).update(params.region).digest();
  const kService = createHmac('sha256', kRegion).update('s3').digest();
  const kSigning = createHmac('sha256', kService).update('aws4_request').digest();
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const base = `${endpointUrl.protocol}//${host}${canonicalUri}`;
  return `${base}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * Produces short-lived upload credentials.
 * - R2 / S3: AWS SigV4 presigned PUT URL (ContentType is a signed header).
 * - Cloudinary: signed upload params (timestamp + public_id + signature).
 * - Fallback: local HMAC-SHA256 binding when cloud credentials are not configured.
 */
export function signMediaUpload(input: SignMediaInput): SignedMedia {
  const now = new Date();
  const expiresIn = Math.max(30, Math.min(input.expiresIn, 300));
  const expiresAt = new Date(now.getTime() + expiresIn * 1000).toISOString();
  const secret = process.env.SIGNING_SECRET || 'dev-only-insecure-signing-secret-change-me';

  const ext = extensionFor(input.contentType);
  const key = `posts/${input.uid}/${Date.now()}-${randomBytes(6).toString('hex')}-${sanitizeBaseName(
    input.fileName,
  )}.${ext}`;

  const provider = (process.env.MEDIA_PROVIDER || 'r2').toLowerCase();
  const localSignature = signUploadBinding({
    secret,
    method: 'PUT',
    key,
    contentType: input.contentType,
    expiresAt,
  });

  if (provider === 'cloudinary') {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
    const apiKey = process.env.CLOUDINARY_API_KEY || '';
    const apiSecret = process.env.CLOUDINARY_API_SECRET || '';
    const timestamp = Math.floor(now.getTime() / 1000);
    const publicId = key.replace(/\.[^.]+$/, '');

    // Cloudinary expects params sorted alphabetically then hashed with the API secret.
    const toSign = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
    const signature = createHash('sha256').update(toSign).digest('hex');

    return {
      provider: 'cloudinary',
      mode: 'cloudinary-signed',
      key,
      uploadUrl: cloudName
        ? `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`
        : null,
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data' },
      publicUrl: cloudName
        ? `https://res.cloudinary.com/${cloudName}/image/upload/${key}`
        : '',
      expiresIn,
      expiresAt,
      signature,
      signatureAlgorithm: 'HMAC-SHA256',
      cloudinary: {
        cloudName,
        apiKey,
        timestamp,
        publicId,
        signature,
        signatureAlgorithm: 'sha256',
      },
    };
  }

  const isS3 = provider === 's3';
  const endpoint = isS3
    ? process.env.AWS_S3_ENDPOINT || 'https://s3.amazonaws.com'
    : process.env.R2_ENDPOINT || '';
  const bucket = process.env.R2_BUCKET || process.env.AWS_S3_BUCKET || '';
  const region = process.env.R2_REGION || process.env.AWS_REGION || (isS3 ? 'us-east-1' : 'auto');
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '';
  const secretAccessKey =
    process.env.R2_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || '';

  if (endpoint && bucket && accessKeyId && secretAccessKey) {
    const uploadUrl = buildAwsPresignedPut({
      endpoint,
      bucket,
      region,
      accessKeyId,
      secretAccessKey,
      key,
      contentType: input.contentType,
      expiresIn,
      now,
    });
    const cdnBase = (process.env.R2_PUBLIC_CDN_URL || `${endpoint.replace(/\/$/, '')}/${bucket}`).replace(
      /\/$/,
      '',
    );

    return {
      provider: isS3 ? 's3' : 'r2',
      mode: 'presigned-put',
      key,
      uploadUrl,
      method: 'PUT',
      headers: { 'Content-Type': input.contentType },
      publicUrl: `${cdnBase}/${encodeKeyPath(key)}`,
      expiresIn,
      expiresAt,
      signature: localSignature,
      signatureAlgorithm: 'AWS4-HMAC-SHA256',
    };
  }

  // Credentials not configured: still return a signed, short-lived binding (HMAC-SHA256).
  return {
    provider: isS3 ? 's3' : 'r2',
    mode: 'hmac-local',
    key,
    uploadUrl: null,
    method: 'PUT',
    headers: { 'Content-Type': input.contentType },
    publicUrl: '',
    expiresIn,
    expiresAt,
    signature: localSignature,
    signatureAlgorithm: 'HMAC-SHA256',
  };
}
