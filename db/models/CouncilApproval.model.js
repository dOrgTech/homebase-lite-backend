const mongoose = require('mongoose');

const Schema = mongoose.Schema;

/**
 * A guardian council member's signature for one action of the council's
 * multisig (a veto or a member change). Kept until enough members have signed
 * for someone to submit it on chain. Rows expire after 30 days.
 */
const CouncilApprovalSchema = new Schema({
  network: { type: String, required: true },
  council: { type: String, required: true },
  counter: { type: Number, required: true },
  // Public key of the member
  key: { type: String, required: true },
  // Canonical JSON of the action, so a member approves an action only once
  actionId: { type: String, required: true },
  action: { type: Schema.Types.Mixed, required: true },
  signature: { type: String, required: true },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 30 * 24 * 60 * 60,
  },
});

CouncilApprovalSchema.index(
  { network: 1, council: 1, counter: 1, key: 1, actionId: 1 },
  { unique: true }
);

const CouncilApprovalModel = mongoose.model(
  'CouncilApproval',
  CouncilApprovalSchema,
  'CouncilApprovals'
);

module.exports = CouncilApprovalModel;
