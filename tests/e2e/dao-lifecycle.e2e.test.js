/**
 * A community from creation to a counted vote, over HTTP with real wallet signatures.
 * Only the chain lookups are stubbed.
 */
const mockBalances = {};
jest.mock('../../utils-eth', () => ({
  ...jest.requireActual('../../utils-eth'),
  getEthCurrentBlockNumber: jest.fn(async () => 1000000),
  getEthTotalSupply: jest.fn(async () => 1000000n),
  getEthUserBalanceAtLevel: jest.fn(async (network, address) => mockBalances[address] ?? 0n)
}));

const request = require('supertest');
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const { app, connectToMongoose } = require('../../server');
const DaoModel = require('../../db/models/Dao.model');
const PollModel = require('../../db/models/Poll.model');
const ChoiceModel = require('../../db/models/Choice.model');
const TokenModel = require('../../db/models/Token.model');
const { signEtherlinkRequest } = require('../fixtures/test-data');

const alice = ethers.Wallet.createRandom();
const bob = ethers.Wallet.createRandom();
const outsider = ethers.Wallet.createRandom();

const daoData = {
  network: 'etherlink_shadownet',
  tokenAddress: '0x444aC1384afA71700eeBDC5d3b05256C8229F008',
  symbol: 'ETT',
  decimals: '18',
  name: 'Test DAO',
  description: 'A test DAO',
  linkToTerms: 'https://example.com/terms',
  picUri: 'ipfs://test',
  requiredTokenOwnership: true,
  allowPublicAccess: true,
  daoContract: null
};

const post = async (path, wallet, data, date) =>
  request(app).post(path).send(await signEtherlinkRequest(wallet, data, date));

const createDao = async () => (await post('/dao/add', alice, daoData)).body.dao;

const createPoll = async (daoID, description = 'A test proposal') => {
  const response = await post('/poll/add', alice, {
    daoID,
    name: 'Should we proceed?',
    description,
    externalLink: '',
    endTime: String(Date.now() + 86400000),
    votingStrategy: 0,
    choices: ['Yes', 'No', 'Abstain']
  });
  expect(response.status).toBe(200);
  const choices = await ChoiceModel.find({ pollID: response.body.pollId }).lean();
  return { pollID: response.body.pollId, choiceId: name => choices.find(choice => choice.name === name)._id.toString() };
};

const vote = (wallet, pollID, choiceId, date) =>
  post('/update/choice', wallet, [{ pollID, choiceId, address: wallet.address }], date);

const votesByChoice = async pollID => {
  const { body } = await request(app).get(`/choices/${pollID}/find`).expect(200);
  return Object.fromEntries(body.map(choice => [choice.name, choice.walletAddresses.map(voter => voter.address)]));
};

describe('E2E: Etherlink community lifecycle', () => {
  beforeAll(async () => {
    await connectToMongoose();
  });

  beforeEach(async () => {
    await DaoModel.deleteMany({});
    await PollModel.deleteMany({});
    await ChoiceModel.deleteMany({});
    await TokenModel.deleteMany({});
    mockBalances[alice.address] = 100n;
    mockBalances[bob.address] = 50n;
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('should go from creation to a counted vote', async () => {
    const created = await post('/dao/add', alice, daoData);
    expect(created.status).toBe(200);
    expect(created.body.dao.members).toEqual([alice.address]);
    expect(created.body.token.symbol).toBe('ETT');
    const daoID = created.body.dao._id;

    const { pollID, choiceId } = await createPoll(daoID);
    expect((await DaoModel.findById(daoID)).polls).toHaveLength(1);
    const { body: poll } = await request(app).get(`/polls/${pollID}/polls`).expect(200);
    expect(poll).toMatchObject({ name: 'Should we proceed?', author: alice.address, referenceBlock: '1000000' });

    expect((await vote(alice, pollID, choiceId('Yes'))).body).toEqual({ success: true });
    expect((await vote(bob, pollID, choiceId('No'))).body).toEqual({ success: true });

    expect(await votesByChoice(pollID)).toEqual({ Yes: [alice.address], No: [bob.address], Abstain: [] });
    await request(app).get(`/choices/${pollID}/votes`).expect(200, '2');
  });

  it('should accept formatted text with links, images and special characters', async () => {
    const description =
      '<p>R&D budget < 10%, see <a href="https://forum.tezos.com">the forum</a></p><img src="https://example.com/chart.png">';

    const created = await post('/dao/add', alice, { ...daoData, name: 'R&D <3', description });
    expect(created.status).toBe(200);

    const { pollID } = await createPoll(created.body.dao._id, description);
    const { body: poll } = await request(app).get(`/polls/${pollID}/polls`).expect(200);
    expect(poll.description).toContain('href="https://forum.tezos.com"');
    expect(poll.description).toContain('src="https://example.com/chart.png"');
  });

  it('should strip scripts from signed text before storing it', async () => {
    const description = '<p>Vote</p><script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:alert(3)">x</a>';

    const created = await post('/dao/add', alice, {
      ...daoData,
      name: '<script>alert(1)</script>Test DAO',
      description,
      linkToTerms: 'javascript:alert(1)'
    });
    expect(created.status).toBe(200);
    const { pollID } = await createPoll(created.body.dao._id, description);

    const dao = await DaoModel.findById(created.body.dao._id).lean();
    expect(dao.name).toBe('Test DAO');
    expect(dao.linkToTerms).toBe('');
    const poll = await PollModel.findById(pollID).lean();
    for (const stored of [dao.description, poll.description]) {
      expect(stored).toContain('<p>Vote</p>');
      expect(stored).not.toMatch(/script|onerror/i);
    }
  });

  it('should strip markup from a linked proposal', async () => {
    const { pollID } = await createPoll((await createDao())._id);

    const response = await post(`/polls/${pollID}/link-proposal`, alice, {
      daoAddress: 'KT1PY9PXm8NMAgSEZg7bUtFjmV2Sj64bKuVV',
      proposalKey: 'abc12edb<img src=x onerror=alert(1)>',
      network: 'mainnet<script>alert(1)</script>'
    });

    expect(response.status).toBe(200);
    const { onchainProposal } = await PollModel.findById(pollID).lean();
    expect(onchainProposal).toMatchObject({ proposalKey: 'abc12edb', network: 'mainnet' });
  });

  it('should move the vote when a voter changes their mind', async () => {
    const { pollID, choiceId } = await createPoll((await createDao())._id);
    const now = Date.now();

    expect((await vote(alice, pollID, choiceId('Yes'), new Date(now - 1000))).status).toBe(200);
    expect((await vote(alice, pollID, choiceId('No'), new Date(now))).status).toBe(200);

    expect(await votesByChoice(pollID)).toEqual({ Yes: [], No: [alice.address], Abstain: [] });
  });

  it('should refuse wallets without the token', async () => {
    const refusedDao = await post('/dao/add', outsider, daoData);
    expect(refusedDao.status).toBe(400);
    expect(await DaoModel.countDocuments()).toBe(0);

    const { pollID, choiceId } = await createPoll((await createDao())._id);
    const refusedVote = await vote(outsider, pollID, choiceId('Yes'));
    expect(refusedVote.status).toBe(400);
    expect(await votesByChoice(pollID)).toEqual({ Yes: [], No: [], Abstain: [] });
  });

  it('should refuse a vote cast in the name of another wallet', async () => {
    const { pollID, choiceId } = await createPoll((await createDao())._id);

    const response = await post('/update/choice', bob, [{ pollID, choiceId: choiceId('Yes'), address: alice.address }]);

    expect(response.status).toBe(400);
    expect(await votesByChoice(pollID)).toEqual({ Yes: [], No: [], Abstain: [] });
  });

  it('should refuse votes after the poll ends', async () => {
    const { pollID, choiceId } = await createPoll((await createDao())._id);
    await PollModel.updateOne({ _id: pollID }, { $set: { endTime: String(Date.now() - 1000) } });

    const response = await vote(alice, pollID, choiceId('Yes'));

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Proposal Already Ended');
  });
});
