const request = require("supertest");
const express = require("express");
const mongoose = require("mongoose");

const councilRoutes = require("./council");
const { securePayload } = require("../middlewares");
const { MAX_PENDING_PER_MEMBER } = require("../components/council");
const { MULTISIG_CODE_HASH, approvalPayload } = require("../services/council.service");
const CouncilApprovalModel = require("../db/models/CouncilApproval.model");
const { connectToMongoose } = require("../db/mongoose-connection");

const app = express();
app.use(express.json());
app.use(securePayload);
app.use("/", councilRoutes);

// Keys and signatures of throwaway wallets (tz1, tz2, tz3). The payload bytes were packed by a Tezos node.
const CHAIN = "NetXdQprcVkpaWU";
const COUNCIL = "KT1Tf9sWqKBsrm8TMgxCDfHqDsoFYU3uGS9U";
const DAO = "KT1VQeVhy7tsaQmo1U4WXTYzPp3ywmPB8FC2";
const KEYS = [
  "edpkuhEcwoLysLvodRxQLzuM3AVZvCuT6koVkUahS53mNBdE8LbuGo",
  "sppk7ZtgF3p3Nh7YThLgknwxfsm8bWsy8AAy9ASFjkRUWnjnfdjRWAU",
  "p2pk65FQSML249QR9iNoeBMtyj3CHPbup26t24yUvKH92rYXMN8ppDQ",
];
const SIGNATURES = [
  "edsigtxtVnLRPSXNrfagS3XVTTe5RFUutZS7Sj2Bf13SweuN5BJeYFN2ypfihc8ShMTik8iW5sp2MdbMYL5oG3aHuuudL93FsVK",
  "spsig1XM8p8ye9m9JzSJdkbh1wVUAmqMgaPo21zSRZBBQQXktR9uypB5QNd5GKgeVHjKq1HamJTWMd5mVBUgnuDfCwRCLnGLK6r",
  "p2sigULHDVDzat7p15JJ9MottTX7aHjyXN9xiViHSS2LwuKD6XoDDebAaQfBnX28LHXqiEAQSL7chYhXrTj186msMEBG16jrm7",
];
const VETO_BYTES =
  "05070707070a000000047a06a7700a0000001601d13eac831b95a24689fc8cc3ba948d0546831b9b0007070007050502000000ec0320053d036d0743036e0a0000002301e4709483418e70cb780a9d44567b38449bb1a17d0064726f705f70726f706f73616c05550369072f0200000004034f032702000000000743036a0000074303690a00000020abababababababababababababababababababababababababababababababab034d031b0743036e0a0000002301e4709483418e70cb780a9d44567b38449bb1a17d0064726f705f70726f706f73616c05550369072f0200000004034f032702000000000743036a0000074303690a00000020cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd034d031b";
const MEMBERS_BYTES =
  "05070707070a000000047a06a7700a0000001601d13eac831b95a24689fc8cc3ba948d0546831b9b000707000705080707000202000000740a00000021008a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c0a0000002201024d4b6cd1361032ca9bd2aeb9d900aa4d45d9ead80ac9423374c451a7254d07660a000000220202591ab771ebbcfd6d9cb9094d106528add1a69d44c2c1f627f089ec58b9c61adf";

const A = "ab".repeat(32);
const B = "cd".repeat(32);
const action = { type: "veto", dao: DAO, proposals: [A, B] };
const approval = (i, over = {}) => ({ counter: 7, action, key: KEYS[i], signature: SIGNATURES[i], ...over });
const url = `/council/mainnet/${COUNCIL}/approvals`;
const post = (body, path = url) => request(app).post(path).send(body);

const mockChain = ({ counter = 7, keys = KEYS, codeHash = MULTISIG_CODE_HASH, comb = false } = {}) => {
  const list = keys.map((string) => ({ string }));
  const args = comb
    ? [{ int: String(counter) }, { int: "2" }, list]
    : [{ int: String(counter) }, { prim: "Pair", args: [{ int: "2" }, list] }];
  axiosMock.onGet(/\/v1\/contracts\/KT1\w+$/).reply(200, { codeHash });
  axiosMock.onGet(/blocks\/head\/header$/).reply(200, { timestamp: new Date().toISOString() });
  axiosMock.onGet(/\/chain_id$/).reply(200, CHAIN);
  axiosMock.onGet(new RegExp(`${COUNCIL}/storage$`)).reply(200, { prim: "Pair", args });
};

describe("Council routes", () => {
  beforeAll(async () => {
    await connectToMongoose();
    await CouncilApprovalModel.init();
  });

  beforeEach(async () => {
    await CouncilApprovalModel.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it("packs the same bytes as a node", async () => {
    expect(await approvalPayload(CHAIN, COUNCIL, 7, action)).toBe(VETO_BYTES);
    expect(await approvalPayload(CHAIN, COUNCIL, 7, { type: "members", threshold: 2, keys: KEYS })).toBe(MEMBERS_BYTES);
  });

  it("stores approvals of tz1, tz2 and tz3 members and returns them", async () => {
    mockChain();
    for (const i of [0, 1, 2]) await post(approval(i)).expect(200);
    const { body } = await request(app).get(url).expect(200);
    expect(body.approvals).toEqual([0, 1, 2].map((i) => approval(i)));
  });

  it("reads storage written as a flat pair", async () => {
    mockChain({ comb: true });
    await post(approval(0)).expect(200);
  });

  it("keeps one row when the same approval is sent again, in any proposal order", async () => {
    mockChain();
    await post(approval(0)).expect(200);
    await post(approval(0, { action: { ...action, proposals: [B, A], extra: "x" } })).expect(200);
    const { body } = await request(app).get(url);
    expect(body.approvals).toEqual([approval(0)]);
  });

  it("rejects signatures that do not match the approval", async () => {
    mockChain();
    await post(approval(0, { signature: SIGNATURES[1] })).expect(403);
    await post(approval(0, { signature: "nonsense" })).expect(403);
    await post(approval(0, { action: { ...action, proposals: [A] } })).expect(403);
    await post(approval(0, { key: KEYS[1] })).expect(403);
    expect(await CouncilApprovalModel.countDocuments()).toBe(0);
  });

  it("rejects outsiders and approvals for a past or future action", async () => {
    mockChain({ keys: KEYS.slice(1) });
    await post(approval(0)).expect(403);
    axiosMock.reset();
    mockChain({ counter: 8 });
    await post(approval(0)).expect(409);
  });

  it("rejects malformed input", async () => {
    mockChain();
    const bad = [
      {},
      approval(0, { counter: "7" }),
      approval(0, { counter: { $gt: 0 } }),
      approval(0, { key: { $ne: null } }),
      approval(0, { signature: null }),
      approval(0, { action: { type: "lambda" } }),
      approval(0, { action: { ...action, dao: "tz1c8PEDNfj6UxoQM2XCyfTHM5KbGGgoqDrH" } }),
      approval(0, { action: { ...action, proposals: [] } }),
      approval(0, { action: { ...action, proposals: ["<b>"] } }),
      approval(0, { action: { type: "members", threshold: 0, keys: KEYS } }),
      approval(0, { action: { type: "members", threshold: 1, keys: [KEYS[0], KEYS[0]] } }),
    ];
    for (const body of bad) await post(body).expect(400);
    await post(approval(0), `/council/nonet/${COUNCIL}/approvals`).expect(400);
    await post(approval(0), "/council/mainnet/KT1nope/approvals").expect(400);
    await request(app).get("/council/nonet/KT1nope/approvals").expect(400);
  });

  it("rejects contracts that are not a guardian council", async () => {
    mockChain({ codeHash: 1 });
    await post(approval(0), `/council/mainnet/${DAO}/approvals`).expect(404);
  });

  it("limits how many actions one member can have waiting", async () => {
    mockChain();
    const rows = Array.from({ length: MAX_PENDING_PER_MEMBER }, (_, i) => ({
      network: "mainnet",
      council: COUNCIL,
      counter: 7,
      key: KEYS[0],
      actionId: String(i),
      action,
      signature: "x",
    }));
    await CouncilApprovalModel.insertMany(rows);
    await post(approval(0)).expect(429);
    await post(approval(1)).expect(200);
  });
});
