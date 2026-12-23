const { MongoMemoryReplSet } = require('mongodb-memory-server');

module.exports = async () => {
  // A replica set, because the API uses transactions and production (Atlas) supports them.
  const mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.TEST_MONGO_URI = mongoServer.getUri();

  // Kept for globalTestTeardown.js
  global.__MONGOSERVER__ = mongoServer;
};
