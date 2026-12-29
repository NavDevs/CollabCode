const mongoose = require('mongoose');

let isConnecting = false;
let retryTimer = null;
let lastPingAt = 0;

const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 30000;
const PING_THROTTLE_MS = 60 * 1000;

const isDBConnected = () => mongoose.connection.readyState === 1;

const scheduleReconnect = (attempt) => {
  if (retryTimer) return;
  const delay = Math.min(RETRY_BASE_MS * attempt, RETRY_MAX_MS);
  console.warn(`🔄 Retrying MongoDB connection in ${delay / 1000}s...`);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connectDB(attempt + 1);
  }, delay);
  if (typeof retryTimer.unref === 'function') {
    retryTimer.unref();
  }
};

const connectDB = async (attempt = 1) => {
  if (isConnecting || isDBConnected()) return;

  if (!process.env.MONGODB_URI) {
    console.error('❌ MONGODB_URI is not set. Will retry in background once configured.');
    return;
  }

  isConnecting = true;
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
    });
    console.log(`✅ MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`❌ MongoDB connection error: ${error.message}`);
    scheduleReconnect(attempt);
  } finally {
    isConnecting = false;
  }
};

mongoose.connection.on('disconnected', () => {
  if (isConnecting) return;
  console.warn('⚠️  MongoDB disconnected.');
  scheduleReconnect(1);
});

// Lightweight throttled ping so uptime checks keep Atlas M0 clusters active
// without hammering the database.
const pingDB = async () => {
  if (!isDBConnected()) return false;
  const now = Date.now();
  if (now - lastPingAt < PING_THROTTLE_MS) return true;

  try {
    await mongoose.connection.db.admin().ping();
    lastPingAt = now;
    return true;
  } catch (error) {
    console.warn(`⚠️  MongoDB ping failed: ${error.message}`);
    return false;
  }
};

module.exports = connectDB;
module.exports.isDBConnected = isDBConnected;
module.exports.pingDB = pingDB;
