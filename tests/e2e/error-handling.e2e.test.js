const request = require('supertest');
const mongoose = require('mongoose');
const { app, connectToMongoose } = require('../../server');
const DaoModel = require('../../db/models/Dao.model');

describe('E2E: Error Handling', () => {
  beforeAll(async () => {
    await connectToMongoose();
  });

  beforeEach(async () => {
    await DaoModel.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('Invalid Input Handling', () => {
    it('should reject malformed payloads', async () => {
      await request(app)
        .post('/dao/add')
        .send({ invalid: 'data' })
        .expect(500, 'Invalid Signature Payload');
    });

    it('should reject oversized payloads', async () => {
      await request(app)
        .post('/dao/add')
        .send({ network: 'etherlink_shadownet', name: 'A'.repeat(200000) })
        .expect(500);

      await request(app).get('/daos?network=etherlink_shadownet').expect(200, []);
    });
  });

  describe('Serverless Environment Simulation', () => {
    it('should work with cache disabled', async () => {
      const originalNetlify = process.env.NETLIFY;
      process.env.NETLIFY = 'true';
      
      delete require.cache[require.resolve('../../db/cache.db')];
      
      const dao = await DaoModel.create({
        name: 'Test DAO',
        tokenAddress: '0xTest',
        tokenType: 'ERC20',
        network: 'etherlink_shadownet',
        votingAddressesCount: 0,
        members: []
      });

      const response = await request(app)
        .get(`/daos/${dao._id}`)
        .expect(200);

      expect(response.body._id).toBe(dao._id.toString());
      
      if (originalNetlify) {
        process.env.NETLIFY = originalNetlify;
      } else {
        delete process.env.NETLIFY;
      }
    });

    it('should handle read-only filesystem gracefully', async () => {
      const originalNetlify = process.env.NETLIFY;
      process.env.NETLIFY = 'true';
      
      jest.isolateModules(() => {
        expect(require('../../db/cache.db').getSync('test-key')).toBeNull();
      });
      
      if (originalNetlify) {
        process.env.NETLIFY = originalNetlify;
      } else {
        delete process.env.NETLIFY;
      }
    });
  });
});

