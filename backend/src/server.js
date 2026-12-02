const mongoose = require('mongoose');
const env = require('./config/env');
const app = require('./app');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Try to reach MongoDB several times before giving up, with a clear message
async function connectMongo(retries = 5) {
  for (let i = 1; i <= retries; i++) {
    try {
      await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 4000 });
      console.log(`MongoDB connected -> ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}`);
      return;
    } catch (err) {
      console.error(`MongoDB connection attempt ${i}/${retries} failed: ${err.message}`);
      if (i === retries) {
        console.error('\nFix: make sure MongoDB is running (Windows: start the "MongoDB" service, or open MongoDB Compass and connect),');
        console.error(`and that MONGO_URI in backend/.env is correct. Current: ${env.mongoUri}\n`);
        process.exit(1);
      }
      await sleep(2000);
    }
  }
}

async function start() {
  await connectMongo();
  const server = app.listen(env.port, () => console.log(`Server running at http://localhost:${env.port} [${env.nodeEnv}]`));

  server.on('error', err => {
    if (err.code === 'EADDRINUSE') console.error(`Port ${env.port} is already in use. Close the other server or change PORT in backend/.env`);
    else console.error(err);
    process.exit(1);
  });

  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected, retrying...'));
  mongoose.connection.on('reconnected', () => console.log('MongoDB reconnected'));

  const stop = async () => {
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));
start();
