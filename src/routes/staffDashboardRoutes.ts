
import { Router, Response } from "express";

import Transaction from "../models/Transaction";
import Loan from "../models/Loan";
import Notification from "../models/Notification";

import {
  authenticateToken,
  requireStaff,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireStaff);

// GET: Staff Dashboard Statistics
router.get("/stats", async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [
      pendingDeposits,
      pendingWithdrawals,
      pendingLoans,
      totalNotifications,
      unreadNotifications,
    ] = await Promise.all([
      Transaction.countDocuments({
        type: "deposit",
        status: "pending",
      }),

      Transaction.countDocuments({
        type: "withdrawal",
        status: "pending",
      }),

      Loan.countDocuments({
        status: "pending",
      }),

      Notification.countDocuments({
        recipient: _req.authUser?.userId,
      }),

      Notification.countDocuments({
        recipient: _req.authUser?.userId,
        isRead: false,
      }),
    ]);

    res.status(200).json({
      success: true,
      message: "Staff dashboard statistics retrieved successfully.",
      data: {
        requests: {
          pendingDeposits,
          pendingWithdrawals,
          pendingLoans,
          totalPending:
            pendingDeposits + pendingWithdrawals + pendingLoans,
        },
        notifications: {
          total: totalNotifications,
          unread: unreadNotifications,
        },
      },
    });
  } catch (error) {
    console.error("Staff dashboard stats error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve staff dashboard statistics.",
    });
  }
});

// GET: Recent Banking Activities
router.get(
  "/recent-activity",
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const transactions = await Transaction.find()
        .sort({ createdAt: -1 })
        .limit(8)
        .select(
          "transactionId type amountPaisa status description createdAt"
        )
        .lean();

      res.status(200).json({
        success: true,
        message: "Recent activities retrieved successfully.",
        data: transactions,
      });
    } catch (error) {
      console.error("Staff recent activity error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to retrieve recent activities.",
      });
    }
  }
);

export default router;
