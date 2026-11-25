
import { Router, type Response } from "express";
import mongoose from "mongoose";
import Loan from "../models/Loan";
import User from "../models/User";
import { randomUUID } from "crypto";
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

// ---------------- EMI CALCULATION ----------------

const calculateEMI = (
  principal: number,
  annualInterestRateBps: number,
  durationMonths: number
) => {
  const monthlyRate = annualInterestRateBps / 10000 / 12;

  if (monthlyRate === 0) {
    const monthlyInstallment = Math.ceil(principal / durationMonths);

    return {
      monthlyInstallmentPaisa: monthlyInstallment,
      totalRepayablePaisa: monthlyInstallment * durationMonths,
    };
  }

  const factor = Math.pow(1 + monthlyRate, durationMonths);

  const monthlyInstallment = Math.ceil(
    (principal * monthlyRate * factor) / (factor - 1)
  );

  const totalRepayable = monthlyInstallment * durationMonths;

  if (
    !Number.isSafeInteger(monthlyInstallment) ||
    !Number.isSafeInteger(totalRepayable)
  ) {
    throw new Error("Loan repayment calculation exceeds safe limits.");
  }

  return {
    monthlyInstallmentPaisa: monthlyInstallment,
    totalRepayablePaisa: totalRepayable,
  };
};

const formatBDT = (paisa: number) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: 2,
  }).format(paisa / 100);

// ---------------- GET ALL LOANS ----------------

router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();
    const loanType = String(req.query.loanType || "").trim();

    const filter: Record<string, unknown> = {};

    if (status) filter.status = status;
    if (loanType) filter.loanType = loanType;

    if (search) {
      const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(safeSearch, "i");

      const matchingCustomers = await User.find({
        $or: [
          { fullName: regex },
          { email: regex },
          { phone: regex },
        ],
      }).select("_id");

      filter.$or = [
        { customer: { $in: matchingCustomers.map((user) => user._id) } },
        { loanType: regex },
      ];
    }

    const [loans, total] = await Promise.all([
      Loan.find(filter)
        .populate("customer", "fullName email phone")
        .populate("disbursementAccount", "accountNumber accountType")
        .populate("assignedStaff", "fullName email")
        .populate("reviewedBy", "fullName email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Loan.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: loans,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Admin Get Loans Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch loan applications.",
    });
  }
});

// ---------------- GET SINGLE LOAN ----------------

router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid loan ID.",
      });
    }

    const loan = await Loan.findById(id)
      .populate("customer", "fullName email phone")
      .populate(
        "disbursementAccount",
        "accountNumber accountType balancePaisa"
      )
      .populate("assignedStaff", "fullName email")
      .populate("reviewedBy", "fullName email");

    if (!loan) {
      return res.status(404).json({
        success: false,
        message: "Loan application not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: loan,
    });
  } catch (error) {
    console.error("Admin Get Loan Details Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch loan details.",
    });
  }
});

// ---------------- UPDATE LOAN STATUS / REVIEW ----------------

router.patch(
  "/:id/status",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const idParam = req.params.id;
      const id = Array.isArray(idParam) ? idParam[0] : idParam;

      if (!id || !mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid loan ID.",
        });
      }

      const {
        status,
        reviewNotes,
        approvedAmountPaisa,
        interestRateBps,
      } = req.body;

      const allowedStatuses = [
        "pending",
        "under_review",
        "approved",
        "rejected",
        "active",
        "completed",
      ];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid loan status.",
        });
      }

      const loan = await Loan.findById(id);

      if (!loan) {
        return res.status(404).json({
          success: false,
          message: "Loan application not found.",
        });
      }

      const previousStatus = loan.status;

      const updateData: Record<string, unknown> = { status };

      if (reviewNotes !== undefined) {
        if (
          typeof reviewNotes !== "string" ||
          reviewNotes.length > 1000
        ) {
          return res.status(400).json({
            success: false,
            message: "Review notes must be a string within 1000 characters.",
          });
        }

        updateData.reviewNotes = reviewNotes.trim();
      }

      if (status === "approved") {
        const approvedAmount =
          approvedAmountPaisa ?? loan.requestedAmountPaisa;

        const interestRate =
          interestRateBps ?? loan.interestRateBps ?? 0;

        if (
          !Number.isSafeInteger(approvedAmount) ||
          approvedAmount <= 0 ||
          approvedAmount > loan.requestedAmountPaisa
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Approved amount must be positive and cannot exceed the requested amount.",
          });
        }

        if (
          !Number.isSafeInteger(interestRate) ||
          interestRate < 0 ||
          interestRate > 100000
        ) {
          return res.status(400).json({
            success: false,
            message: "Interest rate must be between 0 and 1000 percent.",
          });
        }

        const repayment = calculateEMI(
          approvedAmount,
          interestRate,
          loan.durationMonths
        );

        updateData.approvedAmountPaisa = approvedAmount;
        updateData.interestRateBps = interestRate;
        updateData.monthlyInstallmentPaisa =
          repayment.monthlyInstallmentPaisa;
        updateData.totalRepayablePaisa =
          repayment.totalRepayablePaisa;
        updateData.outstandingBalancePaisa =
          repayment.totalRepayablePaisa;
      }

      updateData.reviewedBy = req.authUser?.userId;

      const updatedLoan = await Loan.findByIdAndUpdate(
        id,
        { $set: updateData },
        {
          new: true,
          runValidators: true,
        }
      )
        .populate("customer", "fullName email phone")
        .populate("reviewedBy", "fullName email");

      // Create notification only when approval/rejection is a new status
      if (
        updatedLoan &&
        previousStatus !== status &&
        (status === "approved" || status === "rejected")
      ) {
        const isApproved = status === "approved";

        const amount = isApproved
          ? updatedLoan.approvedAmountPaisa
          : updatedLoan.requestedAmountPaisa;

        await createNotification({
          recipient: loan.customer,
          title: isApproved
            ? "Loan Application Approved"
            : "Loan Application Rejected",
          message: isApproved
            ? `Your ${loan.loanType} loan application has been approved for ${formatBDT(amount)}. Your loan amount will be credited after disbursement.`
            : `Your ${loan.loanType} loan application was rejected.${reviewNotes?.trim() ? ` Reason: ${reviewNotes.trim()}` : ""}`,
          category: "loan",
          relatedLoan: loan._id,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Loan application updated successfully.",
        data: updatedLoan,
      });
    } catch (error) {
      console.error("Admin Update Loan Error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to update loan application.",
      });
    }
  }
);

// ---------------- LOAN DISBURSEMENT ----------------

router.post(
  "/:id/disburse",
  async (req: AuthenticatedRequest, res: Response) => {
    const session = await mongoose.startSession();

    try {
      const idParam = req.params.id;
      const id = Array.isArray(idParam) ? idParam[0] : idParam;

      if (!id || !mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid loan ID.",
        });
      }

      const adminId = req.authUser?.userId;

      if (!adminId || !mongoose.Types.ObjectId.isValid(adminId)) {
        return res.status(401).json({
          success: false,
          message: "Admin authentication required.",
        });
      }

      let disbursedLoan: unknown = null;

      await session.withTransaction(async () => {
        const loan = await Loan.findById(id).session(session);

        if (!loan) {
          throw new Error("LOAN_NOT_FOUND");
        }

        if (loan.status !== "approved" || loan.disbursedAt) {
          throw new Error("LOAN_NOT_READY_FOR_DISBURSEMENT");
        }

        if (!loan.disbursementAccount) {
          throw new Error("DISBURSEMENT_ACCOUNT_NOT_FOUND");
        }

        const amount = loan.approvedAmountPaisa;

        if (!Number.isSafeInteger(amount) || amount <= 0) {
          throw new Error("INVALID_APPROVED_AMOUNT");
        }

        const account = await Account.findOne({
          _id: loan.disbursementAccount,
          owner: loan.customer,
          accountStatus: "active",
        }).session(session);

        if (!account) {
          throw new Error("ACTIVE_ACCOUNT_NOT_FOUND");
        }

        const balanceBefore = account.balancePaisa;
        const balanceAfter = balanceBefore + amount;

        if (!Number.isSafeInteger(balanceAfter)) {
          throw new Error("INVALID_RESULTING_BALANCE");
        }

        const updatedAccount = await Account.findOneAndUpdate(
          {
            _id: account._id,
            owner: loan.customer,
            accountStatus: "active",
            balancePaisa: balanceBefore,
          },
          {
            $set: { balancePaisa: balanceAfter },
          },
          {
            new: true,
            session,
          }
        );

        if (!updatedAccount) {
          throw new Error("ACCOUNT_BALANCE_UPDATE_FAILED");
        }

        const updatedLoan = await Loan.findOneAndUpdate(
          {
            _id: loan._id,
            status: "approved",
            disbursedAt: null,
          },
          {
            $set: {
              status: "active",
              disbursedAt: new Date(),
            },
          },
          {
            new: true,
            session,
            runValidators: true,
          }
        );

        if (!updatedLoan) {
          throw new Error("LOAN_ALREADY_DISBURSED");
        }

        const [disbursementTransaction] = await Transaction.create(
          [
            {
              transactionId: `LND-${Date.now()}-${randomUUID()}`,
              idempotencyKey: `loan-disbursement-${loan._id}`,
              type: "loan_disbursement",
              senderAccount: null,
              receiverAccount: account._id,
              initiatedBy: adminId,
              amountPaisa: amount,
              feePaisa: 0,
              status: "completed",
              description: `Loan disbursement for loan ${loan._id}`,
              reviewedBy: adminId,
              reviewedAt: new Date(),
              reviewNote: "Loan amount disbursed successfully.",
              entries: [
                {
                  account: account._id,
                  direction: "credit",
                  amountPaisa: amount,
                  balanceBeforePaisa: balanceBefore,
                  balanceAfterPaisa: balanceAfter,
                },
              ],
            },
          ],
          { session }
        );

        // Notify customer inside the same database transaction
        await createNotification(
          {
            recipient: loan.customer,
            title: "Loan Amount Disbursed",
            message: `Your approved loan amount of ${formatBDT(amount)} has been credited to your account ${account.accountNumber}.`,
            category: "loan",
            relatedLoan: loan._id,
            relatedTransaction: disbursementTransaction._id,
          },
          session
        );

        disbursedLoan = updatedLoan;
      });

      return res.status(200).json({
        success: true,
        message: "Loan amount disbursed successfully.",
        data: disbursedLoan,
      });
    } catch (error) {
      console.error("Loan Disbursement Error:", error);

      const errorMessage =
        error instanceof Error ? error.message : "";

      const knownErrors: Record<
        string,
        { status: number; message: string }
      > = {
        LOAN_NOT_FOUND: {
          status: 404,
          message: "Loan application not found.",
        },
        LOAN_NOT_READY_FOR_DISBURSEMENT: {
          status: 400,
          message:
            "Only approved and not-yet-disbursed loans can be disbursed.",
        },
        DISBURSEMENT_ACCOUNT_NOT_FOUND: {
          status: 400,
          message: "No disbursement account is selected for this loan.",
        },
        INVALID_APPROVED_AMOUNT: {
          status: 400,
          message: "Invalid approved loan amount.",
        },
        ACTIVE_ACCOUNT_NOT_FOUND: {
          status: 404,
          message: "Customer active account not found.",
        },
        INVALID_RESULTING_BALANCE: {
          status: 400,
          message: "Resulting account balance exceeds safe limits.",
        },
        ACCOUNT_BALANCE_UPDATE_FAILED: {
          status: 409,
          message: "Account balance changed. Please try again.",
        },
        LOAN_ALREADY_DISBURSED: {
          status: 409,
          message: "This loan has already been disbursed.",
        },
      };

      const knownError = knownErrors[errorMessage];

      return res.status(knownError?.status || 500).json({
        success: false,
        message:
          knownError?.message || "Failed to disburse loan amount.",
      });
    } finally {
      await session.endSession();
    }
  }
);

export default router;
