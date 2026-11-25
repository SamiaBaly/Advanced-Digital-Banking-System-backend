
import { Router, Response } from "express";

import User from "../models/User";
import Account from "../models/Account";
import Transaction from "../models/Transaction";
import Loan from "../models/Loan";

import {
  authenticateToken,
  requireAdmin,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

// Protect all routes: Admin only
router.use(authenticateToken, requireAdmin);

// GET: Admin Dashboard Statistics
router.get("/stats", async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [
      totalCustomers,
      activeCustomers,
      totalAccounts,
      activeAccounts,
      balanceResult,
      totalTransactions,
      completedTransactions,
      pendingTransactions,
      totalLoans,
      pendingLoans,
      approvedLoans,
      activeLoans,
    ] = await Promise.all([
      User.countDocuments({ role: "customer" }),

      User.countDocuments({
        role: "customer",
        userStatus: "active",
      }),

      Account.countDocuments(),

      Account.countDocuments({ accountStatus: "active" }),

      Account.aggregate([
        {
          $group: {
            _id: null,
            totalBalancePaisa: { $sum: "$balancePaisa" },
          },
        },
      ]),

      Transaction.countDocuments(),

      Transaction.countDocuments({ status: "completed" }),

      Transaction.countDocuments({ status: "pending" }),

      Loan.countDocuments(),

      Loan.countDocuments({ status: "pending" }),

      Loan.countDocuments({ status: "approved" }),

      Loan.countDocuments({ status: "active" }),
    ]);

    const totalBalancePaisa =
      balanceResult[0]?.totalBalancePaisa ?? 0;

    res.status(200).json({
      success: true,
      message: "Dashboard statistics retrieved successfully.",
      data: {
        customers: {
          total: totalCustomers,
          active: activeCustomers,
        },
        accounts: {
          total: totalAccounts,
          active: activeAccounts,
          totalBalancePaisa,
        },
        transactions: {
          total: totalTransactions,
          completed: completedTransactions,
          pending: pendingTransactions,
        },
        loans: {
          total: totalLoans,
          pending: pendingLoans,
          approved: approvedLoans,
          active: activeLoans,
        },
      },
    });
  } catch (error) {
    console.error("Get dashboard statistics error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve dashboard statistics.",
    });
  }
});

// Get Recent Banking Activity
router.get(
  "/recent-activity",
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const transactions = await Transaction.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .select(
          "transactionId type amountPaisa status description createdAt"
        )
        .lean();

      res.status(200).json({
        success: true,
        message: "Recent banking activities retrieved successfully.",
        data: transactions,
      });
    } catch (error) {
      console.error("Get recent banking activity error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to retrieve recent banking activities.",
      });
    }
  }
);


export default router;
