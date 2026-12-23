const express = require("express");

const { getApprovals, addApproval } = require("../components/council");

const councilRoutes = express.Router();

/**
 * @swagger
 * /council/{network}/{council}/approvals:
 *   get:
 *     summary: Approvals the members of a guardian council have given
 *     tags: [Guardian council]
 *     parameters:
 *       - in: path
 *         name: network
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: council
 *         required: true
 *         description: Address of the council's multisig contract (KT1...)
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: The approvals. Callers must check each signature before relying on it
 *   post:
 *     summary: Add a member's approval
 *     tags: [Guardian council]
 *     parameters:
 *       - in: path
 *         name: network
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: council
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [counter, action, key, signature]
 *             properties:
 *               counter:
 *                 type: integer
 *                 description: The multisig's counter the member signed for
 *               action:
 *                 type: object
 *                 description: '{ type: "veto", dao, proposals } or { type: "members", threshold, keys }'
 *               key:
 *                 type: string
 *                 description: Public key of the member
 *               signature:
 *                 type: string
 *     responses:
 *       200:
 *         description: Approval stored
 *       400:
 *         description: Invalid network, council or approval
 *       403:
 *         description: Not a member, or the signature does not match
 *       404:
 *         description: The contract is not a guardian council
 *       409:
 *         description: The council has completed another action since
 */
councilRoutes
  .route("/council/:network/:council/approvals")
  .get(getApprovals)
  .post(addApproval);

module.exports = councilRoutes;
