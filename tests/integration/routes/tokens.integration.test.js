jest.mock('../../../utils-eth', () => ({
  ...jest.requireActual('../../../utils-eth'),
  getEthTokenHoldersCount: jest.fn(),
  getEthTokenMetadata: jest.fn(),
  getEthUserBalanceAtLevel: jest.fn()
}));
jest.mock('../../../utils', () => ({
  ...jest.requireActual('../../../utils'),
  getUserTotalVotingPowerAtReferenceBlock: jest.fn()
}));

const request = require('supertest');
const mongoose = require('mongoose');
const { app, connectToMongoose } = require('../../../server');
const utils = require('../../../utils');
const utilsEth = require('../../../utils-eth');
const DaoModel = require('../../../db/models/Dao.model');
const TokenModel = require('../../../db/models/Token.model');
const { createTestDAO, createTestEtherlinkDAO, createTestToken } = require('../../fixtures/test-data');

const ETH_TOKEN = '0x444aC1384afA71700eeBDC5d3b05256C8229F008';
const ETH_USER = '0x1111111111111111111111111111111111111111';

describe('Token Routes Integration', () => {
  beforeAll(async () => {
    await connectToMongoose();
  });

  beforeEach(async () => {
    await DaoModel.deleteMany({});
    await TokenModel.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('GET /token/:id - Get token by DAO ID', () => {
    it('should return token for Tezos DAO', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const token = await TokenModel.create(createTestToken(dao._id));

      const response = await request(app)
        .get(`/token/${dao._id}`)
        .expect(200);

      expect(response.body._id).toBe(token._id.toString());
      expect(response.body.tokenAddress).toBe(token.tokenAddress);
      expect(response.body.symbol).toBe(token.symbol);
    });

    it('should return token with holder count for Etherlink', async () => {
      utilsEth.getEthTokenHoldersCount.mockResolvedValue(100);
      const dao = await DaoModel.create(createTestEtherlinkDAO({ tokenAddress: ETH_TOKEN }));
      await TokenModel.create(createTestToken(dao._id, { tokenAddress: ETH_TOKEN, tokenType: 'ERC20' }));

      const response = await request(app)
        .get(`/token/${dao._id}`)
        .expect(200);

      expect(response.body.tokenType).toBe('ERC20');
      expect(response.body.holders).toBe(100);
      expect(utilsEth.getEthTokenHoldersCount).toHaveBeenCalledWith('etherlink_shadownet', ETH_TOKEN);
    });

    it('should return the Etherlink token when the holder count is not available', async () => {
      utilsEth.getEthTokenHoldersCount.mockRejectedValue(new Error('The explorer answered 403'));
      const dao = await DaoModel.create(createTestEtherlinkDAO({ tokenAddress: ETH_TOKEN }));
      await TokenModel.create(createTestToken(dao._id, { tokenAddress: ETH_TOKEN, tokenType: 'ERC20' }));

      const response = await request(app)
        .get(`/token/${dao._id}`)
        .expect(200);

      expect(response.body.tokenAddress).toBe(ETH_TOKEN);
      expect(response.body).not.toHaveProperty('holders');
    });

    it('should return 400 for non-existent token', async () => {
      await request(app)
        .get(`/token/${new mongoose.Types.ObjectId()}`)
        .expect(400);
    });
  });

  describe('GET /network/:network/token/:address/token-id/:tokenID/voting-power - Get voting power', () => {
    it('should return token and XTZ voting power for Tezos', async () => {
      utils.getUserTotalVotingPowerAtReferenceBlock.mockImplementation(
        async (network, address, daoContract, tokenID, level, userAddress, isXTZ) => (isXTZ ? '7' : '100000')
      );
      const dao = await DaoModel.create(createTestDAO());
      const token = await TokenModel.create(createTestToken(dao._id));

      const response = await request(app)
        .get(`/network/ghostnet/token/${token.tokenAddress}/token-id/0/voting-power?userAddress=tz1TestUser&level=5000000`)
        .expect(200);

      expect(response.body).toEqual({ votingWeight: '100000', votingXTZWeight: '7' });
    });

    it('should return voting power for Etherlink', async () => {
      utilsEth.getEthUserBalanceAtLevel.mockResolvedValue(100000000000000000000n);

      const response = await request(app)
        .get(`/network/etherlink_shadownet/token/${ETH_TOKEN}/token-id/0/voting-power?userAddress=${ETH_USER}`)
        .expect(200);

      expect(response.body).toEqual({ votingWeight: '100000000000000000000', votingXTZWeight: 0 });
    });

    it('should return 400 if token not found', async () => {
      await request(app)
        .get('/network/ghostnet/token/KT1NonExistent/token-id/0/voting-power?userAddress=tz1Test&level=5000000')
        .expect(400);
    });
  });

  describe('GET /token - Get token by contract', () => {
    it('should return token metadata from the chain', async () => {
      utilsEth.getEthTokenMetadata.mockResolvedValue({ name: 'Etherlink Test Token', symbol: 'ETT' });

      const response = await request(app)
        .get(`/token?network=etherlink_shadownet&contract=${ETH_TOKEN}`)
        .expect(200);

      expect(response.body).toEqual([{ name: 'Etherlink Test Token', symbol: 'ETT' }]);
    });
  });
});
