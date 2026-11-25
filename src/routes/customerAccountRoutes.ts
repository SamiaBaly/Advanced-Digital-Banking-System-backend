
import { Router, type Response } from "express";
import Account from "../models/Account";
import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken);

// GET LOGGED-IN CUSTOMER ACCOUNTS
router.get(
  "/",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (req.authUser?.role !== "customer") {
        return res.status(403).json({
          success: false,
          message: "Customer access required.",
        });
      }

      const accounts = await Account.find({
        owner: req.authUser.userId,
      })
        .sort({ isPrimary: -1, createdAt: -1 })
        .select(
          "accountNumber accountType balancePaisa currency accountStatus isPrimary branchName createdAt"
        )
        .lean();

      return res.status(200).json({
        success: true,
        message: "Customer accounts retrieved successfully.",
        data: accounts,
      });
    } catch (error) {
      console.error("Customer Get Accounts Error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve customer accounts.",
      });
    }
  }
);

export default router;
