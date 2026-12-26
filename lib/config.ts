export const config = {
  demo: process.env.DEMO_MODE !== "false",
  timezone: process.env.APP_TIMEZONE || "Asia/Kolkata",
  ownerName: process.env.OWNER_NAME || "Vivek",
  calendarId: process.env.GOOGLE_CALENDAR_ID || "primary",
  maxAgeMinutes: Number(process.env.CALENDAR_CACHE_MAX_AGE_MINUTES || 5),
  lookaheadDays: Number(process.env.CALENDAR_LOOKAHEAD_DAYS || 7),
  syncIntervalMinutes: Number(process.env.CALENDAR_SYNC_INTERVAL_MINUTES || 60),
};

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for this integration`);
  return value;
}

export function configuredGoogle(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.TOKEN_ENCRYPTION_KEY);
}
