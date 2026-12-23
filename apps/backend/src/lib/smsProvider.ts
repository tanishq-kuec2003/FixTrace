export async function sendOtpSms(phone: string, code: string): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    console.log(`[DEV OTP] Phone: ${phone} | Code: ${code} (expires in 5 minutes)`);
    return;
  }

  // Hook your production SMS provider (e.g., MSG91 / Twilio) here using process.env keys
  throw new Error('SMS provider is not configured for production environment');
}