
import { Router, type Response } from "express";
import mongoose from "mongoose";
import { randomUUID } from "crypto";

import Account from "../models/Account";
import Transaction from "../models/Transaction";
import { createNotification } from "../services/notificationService";

import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken);

// Bangladesh local day's starting time (UTC+6)
const getBangladeshDayStart = () => {
  const now = new Date();
  const bangladeshTime = new Date(
    now.getTime() + 6 * 60 * 60 * 1000
  );

  return new Date(
    Date.UTC(
      bangladeshTime.getUTCFullYear(),
      bangladeshTime.getUTCMonth(),
      bangladeshTime.getUTCDate()
    ) - 6 * 60 * 60 * 1000
  );
};

// POST FUND TRANSFER
router.post(
  "/",
  async (req: AuthenticatedRequest, res: Response) => {
    const session = await mongoose.startSession();

    try {
      if (req.authUser?.role !== "customer") {
        return res.status(403).json({
          success: false,
          message: "Customer access required.",
        });
      }

      const userId = req.authUser.userId;

      const {
        senderAccountId,
        receiverAccountNumber,
        amountPaisa,
        description,
      } = req.body;

      const idempotencyKey = req.headers["idempotency-key"];

      // Validate idempotency key
      if (
        typeof idempotencyKey !== "string" ||
        idempotencyKey.length < 8 ||
        idempotencyKey.length > 128
      ) {
        return res.status(400).json({
          success: false,
          message: "A valid Idempotency-Key header is required.",
        });
      }

      // Validate input
      if (
        !senderAccountId ||
        typeof receiverAccountNumber !== "string" ||
        !receiverAccountNumber.trim() ||
        !Number.isSafeInteger(amountPaisa) ||
        amountPaisa <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Please provide valid transfer information.",
        });
      }

      if (description && typeof description !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid transaction description.",
        });
      }

      if (description && description.length > 500) {
        return res.status(400).json({
          success: false,
          message: "Description cannot exceed 500 characters.",
        });
      }

      let result: any;
      let alreadyProcessed = false;

      await session.withTransaction(async () => {
        // Check duplicate request
        const existingTransaction = await Transaction.findOne({
          idempotencyKey,
        }).session(session);

        if (existingTransaction) {
          if (
            existingTransaction.initiatedBy.toString() !==
            userId.toString()
          ) {
            throw new Error("IDEMPOTENCY_KEY_CONFLICT");
          }

          result = existingTransaction;
          alreadyProcessed = true;
          return;
        }

        // Find sender account belonging to logged-in customer
        const senderAccount = await Account.findOne({
          _id: senderAccountId,
          owner: userId,
        }).session(session);

        if (!senderAccount) {
          throw new Error("SENDER_ACCOUNT_NOT_FOUND");
        }

        // Find receiver account
        const receiverAccount = await Account.findOne({
          accountNumber: receiverAccountNumber.trim(),
        }).session(session);

        if (!receiverAccount) {
          throw new Error("RECEIVER_ACCOUNT_NOT_FOUND");
        }

        // Prevent self-transfer
        if (
          senderAccount._id.toString() ===
          receiverAccount._id.toString()
        ) {
          throw new Error("SAME_ACCOUNT_TRANSFER");
        }

        // Check account status
        if (senderAccount.accountStatus !== "active") {
          throw new Error("SENDER_ACCOUNT_NOT_ACTIVE");
        }

        if (receiverAccount.accountStatus !== "active") {
          throw new Error("RECEIVER_ACCOUNT_NOT_ACTIVE");
        }

        // Check single transfer limit
        if (
          senderAccount.singleTransferLimitPaisa !== null &&
          senderAccount.singleTransferLimitPaisa !== undefined &&
          amountPaisa > senderAccount.singleTransferLimitPaisa
        ) {
          throw new Error("SINGLE_TRANSFER_LIMIT_EXCEEDED");
        }

        // Check minimum balance
        const minimumBalance =
          senderAccount.minimumBalancePaisa || 0;

        if (
          senderAccount.balancePaisa - amountPaisa <
          minimumBalance
        ) {
          throw new Error("INSUFFICIENT_BALANCE");
        }

        // Check daily transfer limit
        if (
          senderAccount.dailyTransferLimitPaisa !== null &&
          senderAccount.dailyTransferLimitPaisa !== undefined
        ) {
          const dailyStart = getBangladeshDayStart();

          const dailyTransactions = await Transaction.aggregate([
            {
              $match: {
                senderAccount: senderAccount._id,
                type: "fund_transfer",
                status: "completed",
                createdAt: { $gte: dailyStart },
              },
            },
            {
              $group: {
                _id: null,
                totalAmount: { $sum: "$amountPaisa" },
              },
            },
          ]).session(session);

          const alreadyTransferred =
            dailyTransactions[0]?.totalAmount || 0;

          if (
            alreadyTransferred + amountPaisa >
            senderAccount.dailyTransferLimitPaisa
          ) {
            throw new Error("DAILY_TRANSFER_LIMIT_EXCEEDED");
          }
        }

        const senderBalanceBefore = senderAccount.balancePaisa;
        const receiverBalanceBefore = receiverAccount.balancePaisa;

        // Debit sender account
        const updatedSender = await Account.findOneAndUpdate(
          {
            _id: senderAccount._id,
            owner: userId,
            accountStatus: "active",
            balancePaisa: {
              $gte: amountPaisa + minimumBalance,
            },
          },
          {
            $inc: { balancePaisa: -amountPaisa },
          },
          {
            new: true,
            session,
          }
        );

        if (!updatedSender) {
          throw new Error("INSUFFICIENT_BALANCE");
        }

        // Credit receiver account
        const updatedReceiver = await Account.findOneAndUpdate(
          {
            _id: receiverAccount._id,
            accountStatus: "active",
          },
          {
            $inc: { balancePaisa: amountPaisa },
          },
          {
            new: true,
            session,
          }
        );

        if (!updatedReceiver) {
          throw new Error("RECEIVER_ACCOUNT_NOT_ACTIVE");
        }

        // Create completed transaction and ledger entries
        const [transaction] = await Transaction.create(
          [
            {
              transactionId: `TRF-${Date.now()}-${randomUUID()}`,
              idempotencyKey,
              type: "fund_transfer",
              senderAccount: senderAccount._id,
              receiverAccount: receiverAccount._id,
              initiatedBy: userId,
              amountPaisa,
              feePaisa: 0,
              status: "completed",
              description:
                description?.trim() ||
                "Customer fund transfer",
              entries: [
                {
                  account: senderAccount._id,
                  direction: "debit",
                  amountPaisa,
                  balanceBeforePaisa: senderBalanceBefore,
                  balanceAfterPaisa: updatedSender.balancePaisa,
                },
                {
                  account: receiverAccount._id,
                  direction: "credit",
                  amountPaisa,
                  balanceBeforePaisa: receiverBalanceBefore,
                  balanceAfterPaisa: updatedReceiver.balancePaisa,
                },
              ],
            },
          ],
          { session }
        );

        // Notification for sender
        await createNotification(
          {
            recipient: senderAccount.owner,
            title: "Fund Transfer Successful",
            message: `Your transfer of ${(amountPaisa / 100).toFixed(2)} BDT to account ${receiverAccount.accountNumber} was successful.`,
            category: "transaction",
            relatedTransaction: transaction._id,
          },
          session
        );

        // Notification for receiver
        await createNotification(
          {
            recipient: receiverAccount.owner,
            title: "Money Received",
            message: `You received ${(amountPaisa / 100).toFixed(2)} BDT from account ${senderAccount.accountNumber}.`,
            category: "transaction",
            relatedTransaction: transaction._id,
          },
          session
        );

        result = transaction;
      });

      return res.status(alreadyProcessed ? 200 : 201).json({
        success: true,
        message: alreadyProcessed
          ? "This transfer was already processed."
          : "Fund transfer completed successfully.",
        data: result,
      });
    } catch (error: any) {
      console.error("Customer Fund Transfer Error:", error);

      const errors: Record<
        string,
        { status: number; message: string }
      > = {
        IDEMPOTENCY_KEY_CONFLICT: {
          status: 409,
          message: "This Idempotency-Key has already been used.",
        },
        SENDER_ACCOUNT_NOT_FOUND: {
          status: 404,
          message: "Sender account not found.",
        },
        RECEIVER_ACCOUNT_NOT_FOUND: {
          status: 404,
          message: "Receiver account not found.",
        },
        SAME_ACCOUNT_TRANSFER: {
          status: 400,
          message: "You cannot transfer money to the same account.",
        },
        SENDER_ACCOUNT_NOT_ACTIVE: {
          status: 400,
          message: "Your sender account is not active.",
        },
        RECEIVER_ACCOUNT_NOT_ACTIVE: {
          status: 400,
          message: "Receiver account is not active.",
        },
        INSUFFICIENT_BALANCE: {
          status: 400,
          message: "Insufficient available balance.",
        },
        SINGLE_TRANSFER_LIMIT_EXCEEDED: {
          status: 400,
          message: "Single transfer limit exceeded.",
        },
        DAILY_TRANSFER_LIMIT_EXCEEDED: {
          status: 400,
          message: "Daily transfer limit exceeded.",
        },
      };

      const knownError =
        typeof error?.message === "string"
          ? errors[error.message]
          : undefined;

      if (knownError) {
        return res.status(knownError.status).json({
          success: false,
          message: knownError.message,
        });
      }

      return res.status(500).json({
        success: false,
        message: "Fund transfer failed. Please try again.",
      });
    } finally {
      await session.endSession();
    }
  }
);

export default router;
