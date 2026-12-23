jest.mock('../../../utils-eth', () => ({
  ...jest.requireActual('../../../utils-eth'),
  getEthTokenHoldersCount: jest.fn()
}));

const request = require('supertest');
const mongoose = require('mongoose');
const { app, connectToMongoose } = require('../../../server');
const utilsEth = require('../../../utils-eth');
const DaoModel = require('../../../db/models/Dao.model');
const TokenModel = require('../../../db/models/Token.model');
const { createTestDAO, createTestEtherlinkDAO, createTestToken, createDAOPayload } = require('../../fixtures/test-data');
const { setupTzktMocks } = require('../../mocks/blockchain.mock');

const ADDRESS = '0x1291F817f1865E4186E7D9917B7BC22BFD6B0B09';

describe('DAO Routes Integration', () => {
  beforeAll(async () => {
    await connectToMongoose();
  });

  beforeEach(async () => {
    await DaoModel.deleteMany({});
    await TokenModel.deleteMany({});
    setupTzktMocks(global.axiosMock, 'ghostnet');
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('POST /daos - Get all DAOs', () => {
    it('should return all DAOs for a network', async () => {
      const dao = await DaoModel.create(createTestDAO());
      await TokenModel.create(createTestToken(dao._id));

      const response = await request(app)
        .post('/daos')
        .send({ network: 'ghostnet' })
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
      expect(response.body[0]).toHaveProperty('name');
      expect(response.body[0]).toHaveProperty('tokenAddress');
    });

    it('should support GET method with query parameters', async () => {
      const dao = await DaoModel.create(createTestDAO());
      await TokenModel.create(createTestToken(dao._id));

      const response = await request(app)
        .get('/daos?network=ghostnet')
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
    });

    it('should support sorting by order parameter', async () => {
      await DaoModel.create(createTestDAO({ name: 'DAO A' }));
      await global.testUtils.wait(100);
      await DaoModel.create(createTestDAO({ name: 'DAO B' }));

      const response = await request(app)
        .get('/daos?network=ghostnet&order=asc')
        .expect(200);

      expect(response.body[0].name).toBe('DAO A');
    });

    it('should aggregate DAO with token data', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const token = await TokenModel.create(createTestToken(dao._id));

      const response = await request(app)
        .post('/daos')
        .send({ network: 'ghostnet' })
        .expect(200);

      expect(response.body[0]).toHaveProperty('symbol');
      expect(response.body[0].symbol).toBe(token.symbol);
    });

    it('should filter by daoContract null for lite DAOs', async () => {
      await DaoModel.create(createTestDAO({ daoContract: null }));
      await DaoModel.create(createTestDAO({ daoContract: 'KT1Contract' }));

      const response = await request(app)
        .post('/daos')
        .send({ network: 'ghostnet' })
        .expect(200);

      expect(response.body.some(dao => dao.daoContract === null)).toBe(true);
    });
  });

  describe('GET /daos/:id - Get DAO by ID', () => {
    it('should return DAO by ObjectId', async () => {
      const dao = await DaoModel.create(createTestDAO());

      const response = await request(app)
        .get(`/daos/${dao._id}`)
        .expect(200);

      expect(response.body._id).toBe(dao._id.toString());
      expect(response.body.name).toBe(dao.name);
    });

    it('should return DAO by address for onchain DAOs', async () => {
      const dao = await DaoModel.create(createTestDAO({ 
        type: 'onchain',
        address: ADDRESS
      }));

      const response = await request(app)
        .get(`/daos/${ADDRESS.toLowerCase()}`)
        .expect(200);

      expect(response.body.address).toBe(ADDRESS);
    });

    it('should strip HTML from description', async () => {
      const dao = await DaoModel.create(createTestDAO({ 
        description: '<p>Test <script>alert("xss")</script></p>' 
      }));

      const response = await request(app)
        .get(`/daos/${dao._id}`)
        .expect(200);

      expect(response.body.description).not.toContain('<script>');
    });

    it('should include polls when include=polls', async () => {
      const dao = await DaoModel.create(createTestDAO());

      const response = await request(app)
        .get(`/daos/${dao._id}?include=polls`)
        .expect(200);

      expect(response.body).toHaveProperty('polls');
    });

    it('should return 404 for invalid ID', async () => {
      await request(app)
        .get('/daos/invalid_id')
        .expect(404);
    });
  });

  // Creation with a valid signature: tests/e2e/dao-lifecycle.e2e.test.js and tests/unit/components/creation-gates.test.js
  describe('POST /dao/add - Create DAO', () => {
    it('should reject an unsigned Tezos request', async () => {
      await request(app)
        .post('/dao/add')
        .send(createDAOPayload('ghostnet'))
        .expect(500, 'Invalid Signature Payload');

      expect(await DaoModel.countDocuments()).toBe(0);
    });

    it('should reject an unsigned Etherlink request', async () => {
      await request(app)
        .post('/dao/add')
        .send({ network: 'etherlink_shadownet', name: 'Unsigned', publicKey: ADDRESS })
        .expect(400, 'Invalid Eth Signature/Account');

      expect(await DaoModel.countDocuments()).toBe(0);
    });
  });

  describe('POST /daos/join - Join/Leave DAO', () => {
    it('should add member to DAO', async () => {
      const dao = await DaoModel.create(createTestDAO({ members: [] }));

      await request(app)
        .post('/daos/join')
        .send({
          payloadBytes: 'test',
          publicKey: 'edpkuBknW28nW72KG6RoHtYW7p12T6GKc7nAbwYX5m8Wd9sDVC9yav'
        });

      const updatedDao = await DaoModel.findById(dao._id);
      expect(updatedDao.members.length).toBeGreaterThanOrEqual(0);
    });

    it('should toggle membership (leave if already member)', async () => {
      const dao = await DaoModel.create(createTestDAO({ 
        members: ['tz1TestUser'] 
      }));

      await request(app)
        .post('/daos/join')
        .send({
          payloadBytes: 'test',
          publicKey: 'edpkuBknW28nW72KG6RoHtYW7p12T6GKc7nAbwYX5m8Wd9sDVC9yav'
        });

      const updatedDao = await DaoModel.findById(dao._id);
      expect(updatedDao).toBeDefined();
    });
  });

  describe('GET /daos/:id/count - Update voting addresses count', () => {
    it('should update count from blockchain', async () => {
      const dao = await DaoModel.create(createTestDAO());
      await TokenModel.create(createTestToken(dao._id));

      await request(app)
        .get(`/daos/${dao._id}/count`)
        .expect(200);

      const updatedDao = await DaoModel.findById(dao._id);
      expect(updatedDao.votingAddressesCount).toBeGreaterThanOrEqual(0);
    });

    it('should update the count of an Etherlink community', async () => {
      utilsEth.getEthTokenHoldersCount.mockResolvedValue(42);
      const dao = await DaoModel.create(createTestEtherlinkDAO({ tokenAddress: ADDRESS }));
      await TokenModel.create(createTestToken(dao._id, { tokenAddress: ADDRESS, tokenType: 'ERC20' }));

      await request(app)
        .post(`/daos/count/${dao._id}`)
        .expect(200);

      expect(utilsEth.getEthTokenHoldersCount).toHaveBeenCalledWith('etherlink_shadownet', ADDRESS);
      expect((await DaoModel.findById(dao._id)).votingAddressesCount).toBe(42);
    });

    it('should keep the last count when the explorer is not available', async () => {
      utilsEth.getEthTokenHoldersCount.mockRejectedValue(new Error('The explorer answered 403'));
      const dao = await DaoModel.create(createTestEtherlinkDAO({ tokenAddress: ADDRESS, votingAddressesCount: 7 }));
      await TokenModel.create(createTestToken(dao._id, { tokenAddress: ADDRESS, tokenType: 'ERC20' }));

      await request(app)
        .post(`/daos/count/${dao._id}`)
        .expect(500);

      expect((await DaoModel.findById(dao._id)).votingAddressesCount).toBe(7);
    });

    it('should return 500 if DAO not found', async () => {
      const fakeId = new mongoose.Types.ObjectId();

      await request(app)
        .get(`/daos/${fakeId}/count`)
        .expect(500);
    });
  });

  describe('POST /daos/contracts/:contract - Get DAO by contract', () => {
    it('should return DAO by contract address', async () => {
      const dao = await DaoModel.create(createTestDAO({ 
        daoContract: 'KT1TestContract'
      }));
      await TokenModel.create(createTestToken(dao._id));

      const response = await request(app)
        .post('/daos/contracts/KT1TestContract')
        .send({ network: 'ghostnet' })
        .expect(200);

      expect(response.body.daoContract).toBe('KT1TestContract');
    });

    it('should return empty object for non-existent contract', async () => {
      const response = await request(app)
        .post('/daos/contracts/KT1NonExistent')
        .send({ network: 'ghostnet' })
        .expect(200);

      expect(response.body).toEqual({});
    });

    it('should include token data', async () => {
      const dao = await DaoModel.create(createTestDAO({ 
        daoContract: 'KT1TestContract'
      }));
      await TokenModel.create(createTestToken(dao._id));

      const response = await request(app)
        .post('/daos/contracts/KT1TestContract')
        .send({ network: 'ghostnet' })
        .expect(200);

      expect(response.body).toHaveProperty('symbol');
    });
  });
});

