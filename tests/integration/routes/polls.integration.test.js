const request = require('supertest');
const mongoose = require('mongoose');
const { app, connectToMongoose } = require('../../../server');
const DaoModel = require('../../../db/models/Dao.model');
const PollModel = require('../../../db/models/Poll.model');
const { createTestDAO, createTestPoll } = require('../../fixtures/test-data');

describe('Poll Routes Integration', () => {
  beforeAll(async () => {
    await connectToMongoose();
  });

  beforeEach(async () => {
    await DaoModel.deleteMany({});
    await PollModel.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('GET /polls/:id/polls - Get poll by ID', () => {
    it('should return poll by ID', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id));

      const response = await request(app)
        .get(`/polls/${poll._id}/polls`)
        .expect(200);

      expect(response.body._id).toBe(poll._id.toString());
      expect(response.body.name).toBeDefined();
    });

    it('should sanitize HTML in name and description', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll = await PollModel.create(createTestPoll(dao._id, {
        name: '<script>alert("xss")</script>Poll Name',
        description: '<p>Test <b>description</b></p>'
      }));

      const response = await request(app)
        .get(`/polls/${poll._id}/polls`)
        .expect(200);

      expect(response.body.name).not.toContain('<script>');
      expect(response.body.description).not.toContain('<script>');
    });

    it('should return 404 for an unknown poll', async () => {
      await request(app)
        .get(`/polls/${new mongoose.Types.ObjectId()}/polls`)
        .expect(404);
    });

    it('should return 400 for invalid ID', async () => {
      await request(app)
        .get('/polls/invalid_id/polls')
        .expect(400);
    });
  });

  describe('GET /polls/:id/list - Get polls by DAO ID', () => {
    it('should return all polls for a DAO', async () => {
      const dao = await DaoModel.create(createTestDAO());
      await PollModel.create(createTestPoll(dao._id, { name: 'Poll 1' }));
      await PollModel.create(createTestPoll(dao._id, { name: 'Poll 2' }));

      const response = await request(app)
        .get(`/polls/${dao._id}/list`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(2);
    });

    it('should sort polls by _id desc', async () => {
      const dao = await DaoModel.create(createTestDAO());
      const poll1 = await PollModel.create(createTestPoll(dao._id, { name: 'Poll 1' }));
      await global.testUtils.wait(100);
      const poll2 = await PollModel.create(createTestPoll(dao._id, { name: 'Poll 2' }));

      const response = await request(app)
        .get(`/polls/${dao._id}/list`)
        .expect(200);

      expect(response.body[0]._id).toBe(poll2._id.toString());
      expect(response.body[1]._id).toBe(poll1._id.toString());
    });

    it('should return empty array for DAO with no polls', async () => {
      const dao = await DaoModel.create(createTestDAO());

      const response = await request(app)
        .get(`/polls/${dao._id}/list`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(0);
    });
  });

  // Creation with a valid signature: tests/e2e/dao-lifecycle.e2e.test.js and tests/unit/components/creation-gates.test.js
  describe('POST /poll/add - Create poll', () => {
    it('should reject an unsigned request', async () => {
      const dao = await DaoModel.create(createTestDAO());

      await request(app)
        .post('/poll/add')
        .send({ network: 'etherlink_shadownet', daoID: dao._id.toString(), name: 'Unsigned', choices: ['Yes', 'No'] })
        .expect(400, 'Invalid Eth Signature/Account');

      expect(await PollModel.countDocuments()).toBe(0);
    });
  });
});
