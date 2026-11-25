
import { Router, type Response } from "express";
import { randomUUID } from "crypto";
import { Types } from "mongoose";

import Account from "../models/Account";
import Transaction from "../models/Transaction";
import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken);

type RequestType = "deposit" | "withdrawal";

async function createRequest(
  req: AuthenticatedRequest,
  res: Response,
  type: RequestType
) {
  try {
    if (req.authUser?.role !== "customer") {
      return res.status(403).json({
        success: false,
        message: "Customer access required.",
      });
    }

    const { accountId, amountPaisa, description } = req.body;
    const idempotencyKey = String(
      req.headers["idempotency-key"] || ""
    ).trim();

    if (
      !Types.ObjectId.isValid(accountId) ||
      !Number.isSafeInteger(amountPaisa) ||
      amountPaisa <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid account and amount are required.",
      });
    }

    if (
      idempotencyKey.length < 8 ||
      idempotencyKey.length > 128
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid Idempotency-Key is required.",
      });
    }

    const existing = await Transaction.findOne({
      idempotencyKey,
    });

    if (existing) {
      if (
        String(existing.initiatedBy) !==
        req.authUser.userId
      ) {
        return res.status(409).json({
          success: false,
          message: "This request key has already been used.",
        });
      }

      if (
        existing.type !== type ||
        String(
          type === "deposit"
            ? existing.receiverAccount
            : existing.senderAccount
        ) !== String(accountId) ||
        existing.amountPaisa !== amountPaisa
      ) {
        return res.status(409).json({
          success: false,
          message: "Idempotency key was used for a different request.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "This request was already submitted.",
        data: existing,
      });
    }

    const account = await Account.findOne({
      _id: accountId,
      owner: req.authUser.userId,
    });

    if (!account) {
      return res.status(404).json({
        success: false,
        message: "Account not found.",
      });
    }

    if (account.accountStatus !== "active") {
      return res.status(400).json({
        success: false,
        message: "This account is not active.",
      });
    }

    if (
      type === "withdrawal" &&
      account.balancePaisa - amountPaisa <
      account.minimumBalancePaisa
    ) {
      return res.status(400).json({
        success: false,
        message: "Insufficient available balance.",
      });
    }

    const transaction = await Transaction.create({
      transactionId: `REQ-${Date.now()}-${randomUUID()}`,
      idempotencyKey,
      type,
      senderAccount:
        type === "withdrawal" ? account._id : null,
      receiverAccount:
        type === "deposit" ? account._id : null,
      initiatedBy: req.authUser.userId,
      amountPaisa,
      feePaisa: 0,
      status: "pending",
      description:
        typeof description === "string"
          ? description.trim().slice(0, 500)
          : "",
      entries: [],
    });

    return res.status(201).json({
      success: true,
      message: `${type === "deposit" ? "Deposit" : "Withdrawal"
        } request submitted successfully. Awaiting approval.`,
      data: transaction,
    });
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return res.status(409).json({
        success: false,
        message: "This request has already been submitted.",
      });
    }

    console.error("Customer Deposit/Withdrawal Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to submit request.",
    });
  }
}

router.post("/deposit", (req: AuthenticatedRequest, res: Response) =>
  createRequest(req, res, "deposit")
);

router.post(
  "/withdrawal",
  (req: AuthenticatedRequest, res: Response) =>
    createRequest(req, res, "withdrawal")
);

export default router;
