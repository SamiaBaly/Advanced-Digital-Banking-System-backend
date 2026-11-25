
import { Router, Response } from "express";

import User from "../models/User";
import Account from "../models/Account";
import Transaction from "../models/Transaction";
import Loan from "../models/Loan";
import Card from "../models/Card";

import {
  authenticateToken,
  requireAdmin,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireAdmin);

// GET: Admin Reports and Analytics
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const now = new Date();

    const defaultStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)
    );

    const startDate = req.query.startDate
      ? new Date(String(req.query.startDate))
      : defaultStart;

    const endDate = req.query.endDate
      ? new Date(String(req.query.endDate))
      : now;

    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime())
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid report date range.",
      });
      return;
    }

    if (req.query.endDate) {
      endDate.setUTCHours(23, 59, 59, 999);
    }

    if (startDate > endDate) {
      res.status(400).json({
        success: false,
        message: "Start date cannot be after end date.",
      });
      return;
    }

    const dateFilter = {
      createdAt: {
        $gte: startDate,
        $lte: endDate,
      },
    };

    const [
      totalCustomers,
      activeCustomers,
      totalStaff,
      totalAccounts,
      activeAccounts,
      balanceResult,
      accountTypeBreakdown,
      totalTransactions,
      transactionSummary,
      monthlyTransactions,
      transactionTypeBreakdown,
      totalLoans,
      loanStatusBreakdown,
      totalCards,
      debitCards,
      creditCards,
      cardStatusBreakdown,
    ] = await Promise.all([
      User.countDocuments({ role: "customer" }),

      User.countDocuments({
        role: "customer",
        userStatus: "active",
      }),

      User.countDocuments({ role: "bank_staff" }),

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

      Account.aggregate([
        {
          $group: {
            _id: "$accountType",
            count: { $sum: 1 },
          },
        },
      ]),

      Transaction.countDocuments(dateFilter),

      Transaction.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            totalAmountPaisa: { $sum: "$amountPaisa" },
          },
        },
      ]),

      Transaction.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m",
                date: "$createdAt",
                timezone: "UTC",
              },
            },
            count: { $sum: 1 },
            totalAmountPaisa: { $sum: "$amountPaisa" },
          },
        },
        { $sort: { _id: 1 } },
      ]),

      Transaction.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: "$type",
            count: { $sum: 1 },
            totalAmountPaisa: { $sum: "$amountPaisa" },
          },
        },
        { $sort: { count: -1 } },
      ]),

      Loan.countDocuments(dateFilter),

      Loan.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]),

      Card.countDocuments(dateFilter),

      Card.countDocuments({
        ...dateFilter,
        cardType: "debit",
      }),

      Card.countDocuments({
        ...dateFilter,
        cardType: "credit",
      }),

      Card.aggregate([
        { $match: dateFilter },
        {
          $group: {
            _id: "$cardStatus",
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const totalBalancePaisa =
      balanceResult[0]?.totalBalancePaisa ?? 0;

    const transactionsByStatus = {
      pending: 0,
      completed: 0,
      failed: 0,
      reversed: 0,
    };

    let completedAmountPaisa = 0;

    transactionSummary.forEach((item) => {
      if (item._id in transactionsByStatus) {
        transactionsByStatus[
          item._id as keyof typeof transactionsByStatus
        ] = item.count;
      }

      if (item._id === "completed") {
        completedAmountPaisa = item.totalAmountPaisa;
      }
    });

    res.status(200).json({
      success: true,
      message: "Reports retrieved successfully.",
      data: {
        dateRange: {
          startDate,
          endDate,
        },

        overview: {
          customers: {
            total: totalCustomers,
            active: activeCustomers,
          },
          staff: {
            total: totalStaff,
          },
          accounts: {
            total: totalAccounts,
            active: activeAccounts,
            totalBalancePaisa,
          },
        },

        transactions: {
          total: totalTransactions,
          ...transactionsByStatus,
          completedAmountPaisa,
          monthly: monthlyTransactions,
          byType: transactionTypeBreakdown,
        },

        accounts: {
          byType: accountTypeBreakdown,
        },

        loans: {
          total: totalLoans,
          byStatus: loanStatusBreakdown,
        },

        cards: {
          total: totalCards,
          debit: debitCards,
          credit: creditCards,
          byStatus: cardStatusBreakdown,
        },
      },
    });
  } catch (error) {
    console.error("Admin reports error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve reports.",
    });
  }
});

export default router;
