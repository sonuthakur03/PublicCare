import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';

const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;

if (cloudName && apiKey && apiSecret) {
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

export async function runCloudinaryTest(): Promise<boolean> {
  console.log('\n--- 🧪 TEST 2: Cloudinary Image Upload & CDN URL Verification ---');
  try {
    if (!cloudName || !apiKey || !apiSecret) {
      console.warn('⚠️ SKIP: Cloudinary environment variables are not configured.');
      return false;
    }

    const sampleBase64Image =
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

    console.log('📤 Uploading test image payload to Cloudinary...');
    const result = await cloudinary.uploader.upload(sampleBase64Image, {
      folder: 'lalitpur_issues_test',
    });

    console.log('✅ Cloudinary Upload Response:', {
      publicId: result.public_id,
      secureUrl: result.secure_url,
      format: result.format,
    });

    if (!result.secure_url || !result.secure_url.startsWith('https://res.cloudinary.com/')) {
      throw new Error(`Invalid Cloudinary URL returned: ${result.secure_url}`);
    }

    await cloudinary.uploader.destroy(result.public_id);
    console.log('🧹 Cleaned up test image on Cloudinary.');

    console.log('🎉 PASS: Cloudinary Image Upload test passed!\n');
    return true;
  } catch (err: any) {
    console.error('❌ FAIL: Cloudinary test failed:', err);
    return false;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCloudinaryTest().then((pass) => process.exit(pass ? 0 : 1));
}
