import 'dotenv/config';

export function getRequiredJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET environment variable must be configured');
  }
  return secret;
}
