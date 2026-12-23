/**
 * Runs the real ethers client; only the HTTP calls to the Etherlink node and explorer are stubbed.
 */
const { ethers } = require('ethers');
const {
  assertEthNetwork,
  getEthCurrentBlockNumber,
  getEthTokenMetadata,
  getEthTotalSupply,
  getEthUserBalanceAtLevel
} = require('../../utils-eth');

const NETWORK = 'etherlink_shadownet';
const TOKEN = '0x444aC1384afA71700eeBDC5d3b05256C8229F008';
const USER = '0x1111111111111111111111111111111111111111';
const erc20 = new ethers.Interface([
  'function balanceOf(address) view returns (uint256)',
  'function totalSupply() view returns (uint256)'
]);
const hash = `0x${'11'.repeat(32)}`;
const block = {
  number: '0xf4240', hash, parentHash: hash, timestamp: '0x65000000', nonce: '0x0000000000000000', difficulty: '0x0',
  gasLimit: '0x1', gasUsed: '0x0', miner: USER, extraData: '0x', baseFeePerGas: '0x1', transactions: []
};

let calls;
let failCalls;

const answer = ({ id, method, params }) => {
  calls.push({ method, params });
  if (method === 'eth_chainId') return { jsonrpc: '2.0', id, result: '0x1f47b' };
  if (method === 'eth_getBlockByNumber' && !failCalls) return { jsonrpc: '2.0', id, result: block };
  if (method === 'eth_call') {
    const { name } = erc20.parseTransaction({ data: params[0].data });
    const value = name === 'balanceOf' ? 100000000000000000000n : 1000000000000000000000000n;
    return { jsonrpc: '2.0', id, result: erc20.encodeFunctionResult(name, [value]) };
  }
  return { jsonrpc: '2.0', id, error: { code: -32000, message: 'node error' } };
};

describe('Utils - Etherlink Functions', () => {
  const originalFetch = global.fetch;
  let urls;

  beforeAll(() => {
    ethers.FetchRequest.registerGetUrl(async req => {
      urls.push(req.url);
      const payload = JSON.parse(Buffer.from(req.body).toString());
      const result = Array.isArray(payload) ? payload.map(answer) : answer(payload);
      return { statusCode: 200, statusMessage: 'OK', headers: {}, body: Buffer.from(JSON.stringify(result)) };
    });
  });

  beforeEach(() => {
    calls = [];
    urls = [];
    failCalls = false;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should only accept known networks', async () => {
    expect(assertEthNetwork(NETWORK)).toBe(NETWORK);
    expect(() => assertEthNetwork('etherlink-testnet')).toThrow('Network is not supported');
    expect(() => assertEthNetwork('constructor')).toThrow('Network is not supported');
    await expect(getEthCurrentBlockNumber('unknown')).rejects.toThrow('Network is not supported');
  });

  it('should ask the node of the requested network', async () => {
    await getEthCurrentBlockNumber('etherlink_mainnet');
    expect(new Set(urls)).toEqual(new Set(['https://node.mainnet.etherlink.com']));
  });

  it('should fetch the current block number', async () => {
    expect(await getEthCurrentBlockNumber(NETWORK)).toBe(1000000);
  });

  it('should read a balance at the requested block', async () => {
    expect(await getEthUserBalanceAtLevel(NETWORK, USER, TOKEN, '900000')).toBe(100000000000000000000n);

    const [{ params }] = calls.filter(call => call.method === 'eth_call');
    expect(params[0].to.toLowerCase()).toBe(TOKEN.toLowerCase());
    expect(erc20.parseTransaction({ data: params[0].data }).args[0]).toBe(USER);
    expect(Number(params[1])).toBe(900000);
  });

  it('should read a balance at the current block when none is given', async () => {
    await getEthUserBalanceAtLevel(NETWORK, USER, TOKEN, null);

    const [{ params }] = calls.filter(call => call.method === 'eth_call');
    expect(Number(params[1])).toBe(1000000);
  });

  it('should read the total supply', async () => {
    expect(await getEthTotalSupply(NETWORK, TOKEN, 900000)).toBe(1000000000000000000000000n);
  });

  it('should pass on node errors', async () => {
    failCalls = true;
    await expect(getEthCurrentBlockNumber(NETWORK)).rejects.toThrow('node error');
  });

  it('should read token metadata from the explorer', async () => {
    global.fetch = jest.fn(async () => ({
      json: async () => ({ name: 'Etherlink Test Token', symbol: 'ETT', decimals: '18', total_supply: '1000', holders: '100' })
    }));

    expect(await getEthTokenMetadata(NETWORK, TOKEN)).toEqual({
      name: 'Etherlink Test Token', symbol: 'ETT', decimals: '18', totalSupply: '1000', holders: '100'
    });
    expect(global.fetch).toHaveBeenCalledWith(`https://shadownet.explorer.etherlink.com/api/v2/tokens/${TOKEN}`);
  });

  it('should pass on explorer errors', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('explorer down'));
    await expect(getEthTokenMetadata(NETWORK, TOKEN)).rejects.toThrow('explorer down');
  });
});
