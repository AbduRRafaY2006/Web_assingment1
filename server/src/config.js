const env = process.env;

export const config = {
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGO_URI || 'mongodb://127.0.0.1:27017/clinic_queue',
  jwtSecret: env.JWT_SECRET ?? '',
  production: env.NODE_ENV === 'production',
  test: env.NODE_ENV === 'test',
  sessionHours: 8,
};

export function assertConfig() {
  if (config.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET is missing or shorter than 32 characters. Copy .env.example to .env and set it.');
  }
}
