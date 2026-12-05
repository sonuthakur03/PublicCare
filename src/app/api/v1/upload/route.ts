import { NextRequest, NextResponse } from 'next/server';
import { v2 as cloudinary } from 'cloudinary';
import { authorize } from '@/lib/api-auth';
import { rateLimit } from '@/lib/rate-limit';

const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES) || 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    );
  }

  return false;
}

// POST /api/v1/upload
// Receive an authenticated image upload and return a Cloudinary CDN image URL
export async function POST(request: NextRequest) {
  try {
    const auth = await authorize(request);
    if (!auth.user) return auth.error;

    const uploadLimit = rateLimit(`upload:${auth.user.id}`, 20, 10 * 60 * 1000);
    if (!uploadLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many uploads. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(uploadLimit.retryAfterSeconds) } }
      );
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      console.error('Cloudinary is not configured: missing CLOUDINARY_* environment variables.');
      return NextResponse.json(
        { error: 'Image uploads are not configured on this server.' },
        { status: 503 }
      );
    }

    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });

    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
    }

    const mimeType = file.type || '';
    if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
      return NextResponse.json(
        { error: 'Unsupported image type. Upload a JPEG, PNG, or WebP image.' },
        { status: 415 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `Image is too large. Maximum size is ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.` },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    if (!hasValidImageSignature(buffer, mimeType)) {
      return NextResponse.json(
        { error: 'The uploaded file does not match a supported image format.' },
        { status: 415 }
      );
    }

    const dataUri = `data:${mimeType};base64,${buffer.toString('base64')}`;

    const uploadResult = await cloudinary.uploader.upload(dataUri, {
      folder: 'lalitpur_issues',
      resource_type: 'image',
    });

    return NextResponse.json({
      success: true,
      message: 'Image successfully uploaded to Cloudinary CDN.',
      imageUrl: uploadResult.secure_url,
      cloudinaryUrl: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      cloudinaryConfigured: true,
    });
  } catch (error: any) {
    console.error('Cloudinary upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload image. Please try again.' },
      { status: 500 }
    );
  }
}
