// The parsing is real; only the read from the Tezos node is stubbed, so an RPC outage cannot fail the test.
const mockAt = jest.fn();
jest.mock("@taquito/taquito", () => ({
  ...jest.requireActual("@taquito/taquito"),
  TezosToolkit: jest.fn(() => ({ contract: { at: mockAt } })),
}));

const request = require("supertest");
const express = require("express");
const aciRoutes = require("./aci");

const app = express();
app.use(express.json());
app.use("/", aciRoutes);

const CONTRACT = "KT1MFxwTan4ptw6PSc3KK6e1xfzMrCb382tw";

describe("ACI Routes", () => {
  beforeEach(() => {
    mockAt.mockReset();
  });

  it("should return bad status on an invalid address", async () => {
    // Taquito rejects a malformed address with this error before calling the node.
    mockAt.mockRejectedValue(
      Object.assign(new Error('Invalid contract address "I_AM_INVALID_ID"'), { name: "InvalidContractAddressError" })
    );

    await request(app)
      .post("/aci/I_AM_INVALID_ID")
      .expect(400)
      .expect("Content-Type", /json/);
  });

  it("should list the entrypoints of a contract", async () => {
    mockAt.mockResolvedValue({
      entrypoints: {
        entrypoints: {
          mint: { prim: "pair", args: [{ prim: "address", annots: ["%to"] }, { prim: "nat", annots: ["%amount"] }] },
          set_paused: { prim: "bool" },
        },
      },
    });

    const res = await request(app)
      .post(`/aci/${CONTRACT}`)
      .send({ network: "mainnet" })
      .expect(200)
      .expect("Content-Type", /json/);

    expect(mockAt).toHaveBeenCalledWith(CONTRACT);
    expect(res.body).toMatchObject({ name: "entrypoint", type: "or" });
    expect(res.body).toHaveProperty("counter");
    expect(res.body.children).toHaveLength(2);
    expect([...res.body.operations].sort()).toEqual(["mint", "set_paused"]);
  });
});
