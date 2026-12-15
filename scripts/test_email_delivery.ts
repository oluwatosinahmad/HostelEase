import 'dotenv/config';
import crypto from 'crypto';
import { emailService } from '../server/services/emailService.js';

async function main() {
  console.log('\n===========================================================================');
  console.log('📧 HOSTELEASE LIVE EMAIL DELIVERY DIAGNOSTIC & SEND TEST');
  console.log('===========================================================================\n');

  const status = emailService.getConfigStatus();
  console.log('Provider Status:');
  console.log(`  • isConfigured   : ${status.isConfigured}`);
  console.log(`  • activeProvider : ${status.activeProvider}`);
  console.log(`  • hasResendKey   : ${status.hasResendApiKey}`);
  console.log(`  • hasBrevoKey    : ${status.hasBrevoApiKey}`);
  console.log(`  • hasSmtpHost    : ${status.hasSmtpHost}`);
  console.log(`  • fromEmail      : ${status.fromEmail}`);
  for (const note of status.notes) {
    console.log(`  • note           : ${note}`);
  }

  const toArg = process.argv.find((a) => a.startsWith('--to='))?.slice(5) || process.env.TEST_EMAIL_TO || '';

  if (!status.isConfigured) {
    console.error('\n❌ BLOCKED: No email provider API key is configured.');
    console.error('   Add the following to d:\\CampusNest\\.env (and Netlify Environment Variables):');
    console.error('     RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxx');
    console.error('     EMAIL_FROM="Hostel Ease <noreply@yourdomain.com>"');
    console.error('   Then re-run: cmd /c npx tsx scripts/test_email_delivery.ts --to=your@email.com\n');
    process.exit(2);
  }

  if (!toArg || !toArg.includes('@')) {
    console.log('\nℹ️  Provider is configured! Pass a recipient email to perform a live send test:');
    console.log('   cmd /c npx tsx scripts/test_email_delivery.ts --to=your@email.com\n');
    process.exit(0);
  }

  // Generate a test OTP (never printed to logs)
  const testOtp = crypto.randomInt(100000, 999999).toString();
  console.log(`\n🚀 Sending real Verification OTP email to ${toArg} via ${status.activeProvider}...`);

  const verifyResult = await emailService.sendVerificationOTP(toArg, testOtp, 'Hostel Ease Test User');
  if (!verifyResult.success || !verifyResult.messageId) {
    console.error(`❌ Verification OTP email FAILED (${verifyResult.errorCode}): ${verifyResult.error}`);
    process.exit(1);
  }
  console.log(`✅ Verification OTP ACCEPTED by ${verifyResult.provider}! Message ID: ${verifyResult.messageId}`);

  const testResetOtp = crypto.randomInt(100000, 999999).toString();
  console.log(`🚀 Sending real Password Reset OTP email to ${toArg} via ${status.activeProvider}...`);

  const resetResult = await emailService.sendPasswordResetEmail(toArg, '', 'Hostel Ease Test User', testResetOtp);
  if (!resetResult.success || !resetResult.messageId) {
    console.error(`❌ Password Reset OTP email FAILED (${resetResult.errorCode}): ${resetResult.error}`);
    process.exit(1);
  }
  console.log(`✅ Password Reset OTP ACCEPTED by ${resetResult.provider}! Message ID: ${resetResult.messageId}`);
  console.log('\n🎉 LIVE EMAIL DELIVERY VERIFIED! Check the recipient inbox and Resend/Brevo Logs.\n');
}

main().catch((err) => {
  console.error('Fatal error during email delivery test:', err?.message || err);
  process.exit(1);
});
