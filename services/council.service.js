const axios = require("axios");
const { MichelCodecPacker } = require("@taquito/taquito");
const {
  ValidationResult,
  validateAddress,
  validatePublicKey,
  verifySignature,
} = require("@taquito/utils");
const { getRpcUrl, rpcNodes, tzktApi, assertNetwork } = require("./index");

// A guardian council is the standard Tezos multisig that octez-client deploys.
// This is TzKT's hash of its code, the same on every network.
const MULTISIG_CODE_HASH = 123627838;

const MAX_MEMBERS = 50;
const MAX_PROPOSALS = 50;

const packer = new MichelCodecPacker();
const knownCouncils = new Set();

class CouncilError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const isContract = (address) =>
  typeof address === "string" &&
  /^KT1[1-9A-HJ-NP-Za-km-z]{33}$/.test(address) &&
  validateAddress(address) === ValidationResult.VALID;

const isKey = (key) => typeof key === "string" && validatePublicKey(key) === ValidationResult.VALID;

/**
 * Accepts the two actions the app offers and rebuilds them field by field, so
 * nothing else a caller sends is stored. Same canonical form as the app: the
 * proposals of a veto are unique and sorted.
 */
const parseAction = (action) => {
  if (action?.type === "veto") {
    const { dao, proposals } = action;
    if (
      isContract(dao) &&
      Array.isArray(proposals) &&
      proposals.length > 0 &&
      proposals.length <= MAX_PROPOSALS &&
      proposals.every((p) => typeof p === "string" && /^[0-9a-f]{64}$/.test(p))
    ) {
      return { type: "veto", dao, proposals: Array.from(new Set(proposals)).sort() };
    }
  }
  if (action?.type === "members") {
    const { threshold, keys } = action;
    if (
      Array.isArray(keys) &&
      keys.length > 0 &&
      keys.length <= MAX_MEMBERS &&
      keys.every(isKey) &&
      new Set(keys).size === keys.length &&
      Number.isInteger(threshold) &&
      threshold >= 1 &&
      threshold <= keys.length
    ) {
      return { type: "members", threshold, keys: [...keys] };
    }
  }
  throw new CouncilError("Invalid action");
};

const pair = (a, b) => ({ prim: "Pair", args: [a, b] });

const dropProposal = (dao, key) => [
  { prim: "PUSH", args: [{ prim: "address" }, { string: `${dao}%drop_proposal` }] },
  { prim: "CONTRACT", args: [{ prim: "bytes" }] },
  { prim: "IF_NONE", args: [[{ prim: "UNIT" }, { prim: "FAILWITH" }], []] },
  { prim: "PUSH", args: [{ prim: "mutez" }, { int: "0" }] },
  { prim: "PUSH", args: [{ prim: "bytes" }, { bytes: key }] },
  { prim: "TRANSFER_TOKENS" },
  { prim: "CONS" },
];

const actionMicheline = (action) =>
  action.type === "members"
    ? {
        prim: "Right",
        args: [pair({ int: String(action.threshold) }, action.keys.map((k) => ({ string: k })))],
      }
    : {
        prim: "Left",
        args: [
          [
            { prim: "DROP" },
            { prim: "NIL", args: [{ prim: "operation" }] },
            ...action.proposals.flatMap((key) => dropProposal(action.dao, key)),
          ],
        ],
      };

const PAYLOAD_TYPE = {
  prim: "pair",
  args: [
    { prim: "pair", args: [{ prim: "chain_id" }, { prim: "address" }] },
    {
      prim: "pair",
      args: [
        { prim: "nat" },
        {
          prim: "or",
          args: [
            {
              prim: "lambda",
              args: [{ prim: "unit" }, { prim: "list", args: [{ prim: "operation" }] }],
            },
            {
              prim: "pair",
              args: [{ prim: "nat" }, { prim: "list", args: [{ prim: "key" }] }],
            },
          ],
        },
      ],
    },
  ],
};

/** The bytes a member signs, the same ones the contract packs and checks. */
const approvalPayload = async (chainId, council, counter, action) => {
  const { packed } = await packer.packData({
    data: pair(
      pair({ string: chainId }, { string: council }),
      pair({ int: String(counter) }, actionMicheline(action))
    ),
    type: PAYLOAD_TYPE,
  });
  return packed;
};

const assertCouncil = async (network, council) => {
  const id = `${network}:${council}`;
  if (knownCouncils.has(id)) return;
  const { data } = await axios.get(`${tzktApi(network)}/v1/contracts/${council}`);
  if (data?.codeHash !== MULTISIG_CODE_HASH) {
    throw new CouncilError("Not a guardian council", 404);
  }
  knownCouncils.add(id);
};

/** Counter, member keys and chain ID, read from a node. */
const readCouncil = async (network, council) => {
  assertNetwork(network);
  if (!rpcNodes[network]) throw new CouncilError("Network is not supported");
  await assertCouncil(network, council);
  const rpc = await getRpcUrl(network);
  const [{ data: storage }, { data: chainId }] = await Promise.all([
    axios.get(`${rpc}/chains/main/blocks/head/context/contracts/${council}/storage`),
    axios.get(`${rpc}/chains/main/chain_id`),
  ]);
  // Nodes write the nested pairs either way: Pair c (Pair t keys) or Pair c t keys
  const [counter, ...rest] = storage.args;
  const [, keys] = rest.length === 1 ? rest[0].args : rest;
  return { chainId, counter: Number(counter.int), keys: keys.map((k) => k.string) };
};

/** Checks an approval against the chain and returns it in canonical form. */
const verifyApproval = async (network, council, { counter, action, key, signature } = {}) => {
  if (!isContract(council)) throw new CouncilError("Invalid council address");
  if (!Number.isSafeInteger(counter) || counter < 0 || !isKey(key) || typeof signature !== "string") {
    throw new CouncilError("Invalid approval");
  }
  const canonical = parseAction(action);
  const current = await readCouncil(network, council);
  if (!current.keys.includes(key)) {
    throw new CouncilError("Not a member of this council", 403);
  }
  if (counter !== current.counter) {
    throw new CouncilError("The council has completed another action since this approval", 409);
  }
  let valid = false;
  try {
    valid = verifySignature(
      await approvalPayload(current.chainId, council, counter, canonical),
      key,
      signature
    );
  } catch (error) {
    valid = false;
  }
  if (!valid) throw new CouncilError("Invalid signature", 403);
  return { counter, action: canonical, key, signature };
};

module.exports = {
  MULTISIG_CODE_HASH,
  CouncilError,
  approvalPayload,
  isContract,
  parseAction,
  verifyApproval,
};
