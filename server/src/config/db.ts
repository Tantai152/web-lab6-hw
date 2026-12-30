import mongoose from 'mongoose';

/**
 * Clean Mongoose 8 connection helper.
 * Mongoose 8 no longer accepts/needs the legacy `useNewUrlParser` or
 * `useUnifiedTopology` flags, so they are intentionally omitted.
 */
export async function connectDatabase(uri: string): Promise<typeof mongoose> {
  if (!uri) {
    throw new Error('MONGODB_URI is not set');
  }

  mongoose.set('strictQuery', true);

  const connection = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5_000,
    maxPoolSize: 10,
  });

  return connection;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
