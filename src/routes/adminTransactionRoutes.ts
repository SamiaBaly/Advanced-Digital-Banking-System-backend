
import { Router, type Response } from "express";
import mongoose, { Types } from "mongoose";

import Account from "../models/Account";
import Transaction from "../models/Transaction";
import { createNotification } from "../services/notificationService";

import {
  authenticateToken,
  requireAdmin,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireAdmin);

const formatBDT = (paisa: number) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: 2,
  }).format(paisa / 100);

// Get transactions
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();
    const type = String(req.query.type || "").trim();

    const filter: Record<string, unknown> = {};

    if (search) {
      filter.$or = [
        { transactionId: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }

    if (["pending", "completed", "failed", "reversed", "rejected"].includes(status)) {
      filter.status = status;
    }

    if (
      [
        "deposit",
        "withdrawal",
        "fund_transfer",
        "loan_disbursement",
        "loan_repayment",
      ].includes(type)
    ) {
      filter.type = type;
    }

    const [transactions, total] = await Promise.all([
      Transaction.find(filter)
        .populate("senderAccount", "accountNumber accountType")
        .populate("receiverAccount", "accountNumber accountType")
        .populate("initiatedBy", "fullName email role")
        .populate("reviewedBy", "fullName email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Transaction.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Transactions retrieved successfully.",
      data: transactions,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get admin transactions error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve transactions.",
    });
  }
});

// Approve deposit or withdrawal request
router.patch(
  "/:id/approve",
  async (req: AuthenticatedRequest, res: Response) => {
    const session = await mongoose.startSession();

    try {
      const transactionId = String(req.params.id);

      if (!Types.ObjectId.isValid(transactionId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid transaction ID.",
        });
      }

      const reviewNote =
        typeof req.body.reviewNote === "string"
          ? req.body.reviewNote.trim().slice(0, 500)
          : "";

      let approvedTransaction: unknown = null;

      await session.withTransaction(async () => {
        const transaction = await Transaction.findOne({
          _id: transactionId,
          type: { $in: ["deposit", "withdrawal"] },
          status: "pending",
        }).session(session);

        if (!transaction) {
          throw new Error("REQUEST_NOT_FOUND_OR_ALREADY_REVIEWED");
        }

        const accountId =
          transaction.type === "deposit"
            ? transaction.receiverAccount
            : transaction.senderAccount;

        if (!accountId) {
          throw new Error("REQUEST_ACCOUNT_MISSING");
        }

        const account = await Account.findById(accountId).session(session);

        if (!account) {
          throw new Error("ACCOUNT_NOT_FOUND");
        }

        if (!account.owner) {
          throw new Error("ACCOUNT_OWNER_MISSING");
        }

        if (account.accountStatus !== "active") {
          throw new Error("ACCOUNT_NOT_ACTIVE");
        }

        const amount = transaction.amountPaisa;
        const balanceBefore = account.balancePaisa;

        let balanceAfter: number;

        if (transaction.type === "deposit") {
          balanceAfter = balanceBefore + amount;

          if (!Number.isSafeInteger(balanceAfter)) {
            throw new Error("BALANCE_LIMIT_EXCEEDED");
          }
        } else {
          balanceAfter = balanceBefore - amount;

          if (balanceAfter < account.minimumBalancePaisa) {
            throw new Error("INSUFFICIENT_BALANCE");
          }
        }

        const balanceFilter: Record<string, unknown> = {
          _id: account._id,
          accountStatus: "active",
          balancePaisa: balanceBefore,
        };

        if (transaction.type === "withdrawal") {
          balanceFilter.balancePaisa = {
            $gte: amount + account.minimumBalancePaisa,
          };
        }

        const updatedAccount = await Account.findOneAndUpdate(
          balanceFilter,
          { $set: { balancePaisa: balanceAfter } },
          { new: true, session }
        );

        if (!updatedAccount) {
          throw new Error("ACCOUNT_BALANCE_UPDATE_FAILED");
        }

        transaction.status = "completed";
        transaction.reviewedBy = new Types.ObjectId(
          req.authUser!.userId
        );
        transaction.reviewedAt = new Date();
        transaction.reviewNote = reviewNote;

        transaction.entries = [
          {
            account: account._id,
            direction:
              transaction.type === "deposit" ? "credit" : "debit",
            amountPaisa: amount,
            balanceBeforePaisa: balanceBefore,
            balanceAfterPaisa: balanceAfter,
          },
        ];

        await transaction.save({ session });

        await createNotification(
          {
            recipient: account.owner,
            title:
              transaction.type === "deposit"
                ? "Deposit Approved"
                : "Withdrawal Approved",
            message:
              transaction.type === "deposit"
                ? `Your deposit request of ${formatBDT(amount)} has been approved and credited to your account.`
                : `Your withdrawal request of ${formatBDT(amount)} has been approved.`,
            category:
              transaction.type === "deposit" ? "deposit" : "withdrawal",
            relatedTransaction: transaction._id,
          },
          session
        );

        approvedTransaction = transaction.toObject();
      });

      return res.status(200).json({
        success: true,
        message: "Request approved successfully.",
        data: approvedTransaction,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "";

      const errors: Record<string, { status: number; message: string }> = {
        REQUEST_NOT_FOUND_OR_ALREADY_REVIEWED: {
          status: 404,
          message: "Pending request not found or already reviewed.",
        },
        REQUEST_ACCOUNT_MISSING: {
          status: 400,
          message: "Request account information is missing.",
        },
        ACCOUNT_NOT_FOUND: {
          status: 404,
          message: "Account not found.",
        },
        ACCOUNT_OWNER_MISSING: {
          status: 400,
          message: "Account owner information is missing.",
        },
        ACCOUNT_NOT_ACTIVE: {
          status: 400,
          message: "Account is not active.",
        },
        INSUFFICIENT_BALANCE: {
          status: 400,
          message: "Insufficient balance for withdrawal.",
        },
        BALANCE_LIMIT_EXCEEDED: {
          status: 400,
          message: "Account balance limit exceeded.",
        },
        ACCOUNT_BALANCE_UPDATE_FAILED: {
          status: 409,
          message: "Account balance changed. Please try again.",
        },
      };

      const knownError = errors[message];

      if (knownError) {
        return res.status(knownError.status).json({
          success: false,
          message: knownError.message,
        });
      }

      console.error("Approve transaction request error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to approve request.",
      });
    } finally {
      await session.endSession();
    }
  }
);

// Reject deposit or withdrawal request
router.patch(
  "/:id/reject",
  async (req: AuthenticatedRequest, res: Response) => {
    const session = await mongoose.startSession();

    try {
      const transactionId = String(req.params.id);

      if (!Types.ObjectId.isValid(transactionId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid transaction ID.",
        });
      }

      const reviewNote =
        typeof req.body.reviewNote === "string"
          ? req.body.reviewNote.trim().slice(0, 500)
          : "";

      let rejectedTransaction: unknown = null;

      await session.withTransaction(async () => {
        const transaction = await Transaction.findOne({
          _id: transactionId,
          type: { $in: ["deposit", "withdrawal"] },
          status: "pending",
        }).session(session);

        if (!transaction) {
          throw new Error("REQUEST_NOT_FOUND_OR_ALREADY_REVIEWED");
        }

        const accountId =
          transaction.type === "deposit"
            ? transaction.receiverAccount
            : transaction.senderAccount;

        if (!accountId) {
          throw new Error("REQUEST_ACCOUNT_MISSING");
        }

        const account = await Account.findById(accountId).session(session);

        if (!account) {
          throw new Error("ACCOUNT_NOT_FOUND");
        }

        if (!account.owner) {
          throw new Error("ACCOUNT_OWNER_MISSING");
        }

        transaction.status = "rejected";
        transaction.reviewedBy = new Types.ObjectId(
          req.authUser!.userId
        );
        transaction.reviewedAt = new Date();
        transaction.reviewNote = reviewNote;

        await transaction.save({ session });

        await createNotification(
          {
            recipient: account.owner,
            title:
              transaction.type === "deposit"
                ? "Deposit Request Rejected"
                : "Withdrawal Request Rejected",
            message:
              transaction.type === "deposit"
                ? `Your deposit request of ${formatBDT(transaction.amountPaisa)} was rejected.${reviewNote ? ` Reason: ${reviewNote}` : ""}`
                : `Your withdrawal request of ${formatBDT(transaction.amountPaisa)} was rejected.${reviewNote ? ` Reason: ${reviewNote}` : ""}`,
            category:
              transaction.type === "deposit" ? "deposit" : "withdrawal",
            relatedTransaction: transaction._id,
          },
          session
        );

        rejectedTransaction = transaction.toObject();
      });

      return res.status(200).json({
        success: true,
        message: "Request rejected successfully.",
        data: rejectedTransaction,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "";

      if (message === "REQUEST_NOT_FOUND_OR_ALREADY_REVIEWED") {
        return res.status(404).json({
          success: false,
          message: "Pending request not found or already reviewed.",
        });
      }

      if (message === "REQUEST_ACCOUNT_MISSING") {
        return res.status(400).json({
          success: false,
          message: "Request account information is missing.",
        });
      }

      if (message === "ACCOUNT_NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Account not found.",
        });
      }

      if (message === "ACCOUNT_OWNER_MISSING") {
        return res.status(400).json({
          success: false,
          message: "Account owner information is missing.",
        });
      }

      console.error("Reject transaction request error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to reject request.",
      });
    } finally {
      await session.endSession();
    }
  }
);

export default router;
