const request = require('supertest');
const mongoose = require('mongoose');
const { app, connectToMongoose } = require('../../../server');
const DaoModel = require('../../../db/models/Dao.model');
const PollModel = require('../../../db/models/Poll.model');
const ChoiceModel = require('../../../db/models/Choice.model');
const { createTestDAO, createTestPoll, createTestChoice } = require('../../fixtures/test-data');

describe('Choice/Voting Routes Integration', () => {
  beforeAll(async () => {
    await connectToMongoose();
  });

  beforeEach(async () => {
    await DaoModel.deleteMany({});
    await PollModel.deleteMany({});
    await ChoiceModel.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('GET /choices/:pollId/find - Get choices by poll ID', () => {
    it('should return all choices for a poll', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));
      await ChoiceModel.create(createTestChoice(poll._id, { name: 'Yes' }));
      await ChoiceModel.create(createTestChoice(poll._id, { name: 'No' }));

      const response = await request(app)
        .get(`/choices/${poll._id}/find`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(2);
      expect(response.body[0].name).toBeDefined();
    });

    it('should return empty array for poll with no choices', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));

      const response = await request(app)
        .get(`/choices/${poll._id}/find`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(0);
    });

    it('should include wallet addresses in choices', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));
      await ChoiceModel.create(createTestChoice(poll._id, {
        name: 'Yes',
        walletAddresses: [
          { address: 'tz1User1', balanceAtReferenceBlock: '100000' }
        ]
      }));

      const response = await request(app)
        .get(`/choices/${poll._id}/find`)
        .expect(200);

      expect(response.body[0].walletAddresses).toBeDefined();
      expect(response.body[0].walletAddresses.length).toBe(1);
    });
  });

  // Votes with a valid signature: tests/e2e/dao-lifecycle.e2e.test.js and tests/unit/components/vote-integrity.test.js
  describe('POST /update/choice - Cast vote', () => {
    it('should reject an unsigned vote', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));
      const choice = await ChoiceModel.create(createTestChoice(poll._id));

      await request(app)
        .post('/update/choice')
        .send({
          network: 'etherlink_shadownet',
          payloadObj: [{ pollID: poll._id, choiceId: choice._id, address: '0xTestUser' }]
        })
        .expect(400, 'Invalid Eth Signature/Account');

      expect((await ChoiceModel.findById(choice._id)).walletAddresses).toHaveLength(0);
    });
  });

  describe('GET /choices/:address/user_votes - Get user votes', () => {
    it('should return all votes by user', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));
      await ChoiceModel.create(createTestChoice(poll._id, {
        walletAddresses: [
          { address: 'tz1TestUser', balanceAtReferenceBlock: '100000' }
        ]
      }));
      await ChoiceModel.create(createTestChoice(poll._id, { name: 'Not chosen' }));

      const response = await request(app)
        .get('/choices/tz1TestUser/user_votes')
        .expect(200);

      expect(response.body.map(choice => choice.name)).toEqual(['Choice 1']);
    });
  });

  describe('GET /choices/:pollId/votes - Get vote count', () => {
    it('should return total vote count for poll', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));
      await ChoiceModel.create(createTestChoice(poll._id, {
        walletAddresses: [
          { address: 'tz1User1', balanceAtReferenceBlock: '100000' },
          { address: 'tz1User2', balanceAtReferenceBlock: '200000' }
        ]
      }));
      await ChoiceModel.create(createTestChoice(poll._id, {
        walletAddresses: [
          { address: 'tz1User3', balanceAtReferenceBlock: '150000' }
        ]
      }));

      const response = await request(app)
        .get(`/choices/${poll._id}/votes`)
        .expect(200);

      expect(response.body).toBe(3);
    });

    it('should return 0 for poll with no votes', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));
      await ChoiceModel.create(createTestChoice(poll._id));

      const response = await request(app)
        .get(`/choices/${poll._id}/votes`)
        .expect(200);

      expect(response.body).toBe(0);
    });
  });
});

