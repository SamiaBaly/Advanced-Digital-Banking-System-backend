
import { Router, type Response } from "express";
import Account from "../models/Account";
import Transaction from "../models/Transaction";

import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken);

// GET LOGGED-IN CUSTOMER TRANSACTIONS
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.authUser?.role !== "customer") {
      return res.status(403).json({
        success: false,
        message: "Customer access required.",
      });
    }

    const userId = req.authUser.userId;

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();
    const type = String(req.query.type || "").trim();

    // Find only accounts belonging to this customer
    const accounts = await Account.find({ owner: userId })
      .select("_id")
      .lean();

    const accountIds = accounts.map((account) => account._id);

    if (accountIds.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No transactions found.",
        data: [],
        pagination: {
          total: 0,
          page,
          limit,
          totalPages: 0,
        },
      });
    }

    // Customer can only see transactions related to their own accounts
    const filter: Record<string, unknown> = {
      $or: [
        { senderAccount: { $in: accountIds } },
        { receiverAccount: { $in: accountIds } },
        { "entries.account": { $in: accountIds } },
      ],
    };

    if (search) {
      filter.$and = [
        {
          $or: [
            { transactionId: { $regex: search, $options: "i" } },
            { description: { $regex: search, $options: "i" } },
          ],
        },
      ];
    }

    if (["pending", "completed", "failed", "reversed"].includes(status)) {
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
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Transaction.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Customer transactions retrieved successfully.",
      data: transactions,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get customer transactions error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve customer transactions.",
    });
  }
});

export default router;
