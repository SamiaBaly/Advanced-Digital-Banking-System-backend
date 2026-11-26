import { Router, type Response } from "express";
import mongoose, { Types } from "mongoose";

import Account from "../models/Account";
import Transaction from "../models/Transaction";
import Notification from "../models/Notification";

import {
  authenticateToken,
  requireStaff,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireStaff);

class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "HttpError";
  }
}

type RequestType = "deposit" | "withdrawal";
type ReviewAction = "approve" | "reject";

// GET: Pending Deposit and Withdrawal Requests
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const type = String(req.query.type || "").trim();
    const status = String(req.query.status || "pending").trim();
    const search = String(req.query.search || "").trim();

    const filter: Record<string, unknown> = {
      type: { $in: ["deposit", "withdrawal"] },
    };

    if (["deposit", "withdrawal"].includes(type)) {
      filter.type = type;
    }

    if (["pending", "completed", "rejected"].includes(status)) {
      filter.status = status;
    }

    if (search) {
      filter.$or = [
        { transactionId: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }

    const [transactions, total] = await Promise.all([
      Transaction.find(filter)
        .populate("initiatedBy", "fullName email")
        .populate("senderAccount", "accountNumber accountType")
        .populate("receiverAccount", "accountNumber accountType")
        .populate("reviewedBy", "fullName email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Transaction.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Staff transaction requests retrieved successfully.",
      data: transactions,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error: unknown) {
    console.error("Staff transaction requests error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve transaction requests.",
    });
  }
});

// GET: All Transaction History for Staff
router.get("/history", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const type = String(req.query.type || "").trim();
    const status = String(req.query.status || "").trim();
    const search = String(req.query.search || "").trim();

    const filter: Record<string, unknown> = {};

    if (type) {
      filter.type = type;
    }

    if (status) {
      filter.status = status;
    }

    if (search) {
      filter.$or = [
        { transactionId: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }

    const [transactions, total] = await Promise.all([
      Transaction.find(filter)
        .populate("initiatedBy", "fullName email")
        .populate("senderAccount", "accountNumber accountType")
        .populate("receiverAccount", "accountNumber accountType")
        .populate("reviewedBy", "fullName email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Transaction.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Transaction history retrieved successfully.",
      data: transactions,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error: unknown) {
    console.error("Staff transaction history error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve transaction history.",
    });
  }
});


// PATCH: Approve or Reject a Deposit / Withdrawal Request
router.patch(
  "/:id/review",
  async (req: AuthenticatedRequest, res: Response) => {
    const session = await mongoose.startSession();

    try {
      const transactionId = String(req.params.id || "");
      const action = String(req.body.action || "").trim() as ReviewAction;
      const reviewNote =
        typeof req.body.reviewNote === "string"
          ? req.body.reviewNote.trim().slice(0, 500)
          : "";

      if (!Types.ObjectId.isValid(transactionId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid transaction ID.",
        });
      }

      if (!["approve", "reject"].includes(action)) {
        return res.status(400).json({
          success: false,
          message: "Action must be approve or reject.",
        });
      }

      if (action === "reject" && !reviewNote) {
        return res.status(400).json({
          success: false,
          message: "A rejection reason is required.",
        });
      }

      let responseData: {
        transactionId: string;
        status: string;
        amountPaisa: number;
        balanceAfterPaisa: number | null;
      } | null = null;

      await session.withTransaction(async () => {
        const transaction = await Transaction.findById(
          transactionId
        ).session(session);

        if (!transaction) {
          throw new HttpError(404, "Transaction request not found.");
        }

        if (
          transaction.type !== "deposit" &&
          transaction.type !== "withdrawal"
        ) {
          throw new HttpError(
            400,
            "Only deposit and withdrawal requests can be reviewed here."
          );
        }

        if (transaction.status !== "pending") {
          throw new HttpError(
            409,
            "This request has already been reviewed."
          );
        }

        const nextStatus =
          action === "approve" ? "completed" : "rejected";

        // Claim the pending request first.
        // A second reviewer cannot claim an already-reviewed request.
        const claimedTransaction = await Transaction.findOneAndUpdate(
          {
            _id: transaction._id,
            status: "pending",
          },
          {
            $set: {
              status: nextStatus,
              reviewedBy: new Types.ObjectId(req.authUser!.userId),
              reviewedAt: new Date(),
              reviewNote,
            },
          },
          {
            new: true,
            session,
          }
        );

        if (!claimedTransaction) {
          throw new HttpError(
            409,
            "This request has already been reviewed."
          );
        }

        let balanceAfterPaisa: number | null = null;

        if (action === "approve") {
          const accountId =
            transaction.type === "deposit"
              ? transaction.receiverAccount
              : transaction.senderAccount;

          if (!accountId) {
            throw new HttpError(
              400,
              "The transaction does not have a valid account."
            );
          }

          const account = await Account.findById(accountId).session(
            session
          );

          if (!account) {
            throw new HttpError(404, "Customer account not found.");
          }

          if (account.accountStatus !== "active") {
            throw new HttpError(
              400,
              "This customer account is not active."
            );
          }

          const balanceBeforePaisa = account.balancePaisa;
          const amountPaisa = transaction.amountPaisa;

          const balanceAfter =
            transaction.type === "deposit"
              ? balanceBeforePaisa + amountPaisa
              : balanceBeforePaisa - amountPaisa;

          if (!Number.isSafeInteger(balanceAfter)) {
            throw new HttpError(
              400,
              "The resulting account balance is invalid."
            );
          }

          if (
            transaction.type === "withdrawal" &&
            balanceAfter < account.minimumBalancePaisa
          ) {
            throw new HttpError(
              400,
              "Insufficient available balance for this withdrawal."
            );
          }

          // Conditional update prevents stale balance updates.
          const updatedAccount = await Account.findOneAndUpdate(
            {
              _id: account._id,
              accountStatus: "active",
              balancePaisa: balanceBeforePaisa,
            },
            {
              $inc: {
                balancePaisa:
                  transaction.type === "deposit"
                    ? amountPaisa
                    : -amountPaisa,
              },
            },
            {
              new: true,
              session,
            }
          );

          if (!updatedAccount) {
            throw new HttpError(
              409,
              "Account balance changed. Please review the request again."
            );
          }

          balanceAfterPaisa = updatedAccount.balancePaisa;

          await Transaction.updateOne(
            { _id: transaction._id },
            {
              $set: {
                entries: [
                  {
                    account: account._id,
                    direction:
                      transaction.type === "deposit"
                        ? "credit"
                        : "debit",
                    amountPaisa,
                    balanceBeforePaisa,
                    balanceAfterPaisa,
                  },
                ],
              },
            },
            { session }
          );
        }

        // Notify the customer inside the same database transaction.
        await Notification.create(
          [
            {
              recipient: transaction.initiatedBy,
              title:
                transaction.type === "deposit"
                  ? `Deposit ${action === "approve" ? "Approved" : "Rejected"}`
                  : `Withdrawal ${action === "approve" ? "Approved" : "Rejected"}`,
              message:
                action === "approve"
                  ? `Your ${transaction.type} request of BDT ${(transaction.amountPaisa / 100).toFixed(2)} has been approved.`
                  : `Your ${transaction.type} request of BDT ${(transaction.amountPaisa / 100).toFixed(2)} was rejected. Reason: ${reviewNote}`,
              category: transaction.type,
              relatedTransaction: transaction._id,
            },
          ],
          { session }
        );

        responseData = {
          transactionId: transaction.transactionId,
          status: nextStatus,
          amountPaisa: transaction.amountPaisa,
          balanceAfterPaisa,
        };
      });

      return res.status(200).json({
        success: true,
        message:
          action === "approve"
            ? "Transaction request approved successfully."
            : "Transaction request rejected successfully.",
        data: responseData,
      });
    } catch (error: unknown) {
      console.error("Staff transaction review error:", error);

      if (error instanceof HttpError) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }

      return res.status(500).json({
        success: false,
        message: "Failed to review transaction request.",
      });
    } finally {
      await session.endSession();
    }
  }
);

export default router;