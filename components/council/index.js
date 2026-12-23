const CouncilApprovalModel = require("../../db/models/CouncilApproval.model");
const { catchAsync } = require("../../services/response.util");
const { networkNameMap } = require("../../services");
const { CouncilError, isContract, verifyApproval } = require("../../services/council.service");

// Different actions one member can have waiting at the same time.
const MAX_PENDING_PER_MEMBER = 50;
const MAX_RETURNED = 1000;

const councilParams = (req) => {
  const { network, council } = req.params;
  if (!Object.prototype.hasOwnProperty.call(networkNameMap, network)) {
    throw new CouncilError("Network is not supported");
  }
  if (!isContract(council)) throw new CouncilError("Invalid council address");
  return { network, council };
};

/** Approvals given to a council, for its latest actions first. */
const getApprovals = catchAsync(async (req, response) => {
  const rows = await CouncilApprovalModel.find(councilParams(req))
    .sort({ counter: -1, createdAt: 1 })
    .limit(MAX_RETURNED)
    .lean();
  return response.json({
    approvals: rows.map(({ counter, action, key, signature }) => ({ counter, action, key, signature })),
  });
});

/** Stores one member's approval after checking the signature against the chain. */
const addApproval = catchAsync(async (req, response) => {
  const scope = councilParams(req);
  const approval = await verifyApproval(scope.network, scope.council, req.body || {});
  const member = { ...scope, counter: approval.counter, key: approval.key };
  const id = { ...member, actionId: JSON.stringify(approval.action) };

  const exists = await CouncilApprovalModel.exists(id);
  if (!exists && (await CouncilApprovalModel.countDocuments(member)) >= MAX_PENDING_PER_MEMBER) {
    throw new CouncilError("Too many approvals waiting", 429);
  }
  await CouncilApprovalModel.updateOne(
    id,
    { $set: { signature: approval.signature }, $setOnInsert: { action: approval.action } },
    { upsert: true }
  );
  return response.json({ ok: true });
});

module.exports = { getApprovals, addApproval, MAX_PENDING_PER_MEMBER };
