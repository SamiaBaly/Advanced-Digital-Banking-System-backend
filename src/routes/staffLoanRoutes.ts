
import { Router, type Response } from "express";
import mongoose from "mongoose";
import { randomUUID } from "crypto";

import Loan from "../models/Loan";
import User from "../models/User";
import Account from "../models/Account";
import Transaction from "../models/Transaction";

import {
  authenticateToken,
  requireStaff,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

import { createNotification } from "../services/notificationService";

const router = Router();

router.use(authenticateToken, requireStaff);

const formatBDT = (paisa: number) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: 2,
  }).format(paisa / 100);

const calculateEMI = (
  principal: number,
  annualInterestRateBps: number,
  durationMonths: number
) => {
  const monthlyRate = annualInterestRateBps / 10000 / 12;

  const monthlyInstallment =
    monthlyRate === 0
      ? Math.ceil(principal / durationMonths)
      : Math.ceil(
        (principal *
          monthlyRate *
          Math.pow(1 + monthlyRate, durationMonths)) /
        (Math.pow(1 + monthlyRate, durationMonths) - 1)
      );

  const totalRepayable = monthlyInstallment * durationMonths;

  if (
    !Number.isSafeInteger(monthlyInstallment) ||
    !Number.isSafeInteger(totalRepayable)
  ) {
    throw new Error("INVALID_REPAYMENT_CALCULATION");
  }

  return {
    monthlyInstallmentPaisa: monthlyInstallment,
    totalRepayablePaisa: totalRepayable,
  };
};

// GET ALL STAFF LOAN REQUESTS
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "pending").trim();
    const loanType = String(req.query.loanType || "").trim();

    const filter: Record<string, unknown> = {};

    if (status && status !== "all") filter.status = status;
    if (loanType && loanType !== "all") filter.loanType = loanType;

    if (search) {
      const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(safeSearch, "i");

      const matchingCustomers = await User.find({
        $or: [{ fullName: regex }, { email: regex }, { phone: regex }],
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
    console.error("Staff Get Loans Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch loan applications.",
    });
  }
});

// GET SINGLE LOAN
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
    console.error("Staff Get Loan Details Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch loan details.",
    });
  }
});

// ASSIGN / UNDER REVIEW / APPROVE / REJECT
router.patch("/:id/review", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const staffId = req.authUser?.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid loan ID.",
      });
    }

    if (!staffId) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    const {
      action,
      reviewNotes,
      approvedAmountPaisa,
      interestRateBps,
    } = req.body;

    if (!["under_review", "approved", "rejected"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: "Invalid loan review action.",
      });
    }

    if (
      reviewNotes !== undefined &&
      (typeof reviewNotes !== "string" || reviewNotes.length > 1000)
    ) {
      return res.status(400).json({
        success: false,
        message: "Review notes must be within 1000 characters.",
      });
    }

    if (action === "rejected" && !reviewNotes?.trim()) {
      return res.status(400).json({
        success: false,
        message: "A rejection reason is required.",
      });
    }

    const session = await mongoose.startSession();

    try {
      let updatedLoan: any = null;

      await session.withTransaction(async () => {
        const loan = await Loan.findOneAndUpdate(
          {
            _id: id,
            status: { $in: ["pending", "under_review"] },
          },
          {
            $set: {
              status: action,
              assignedStaff: staffId,
              reviewedBy: staffId,
              reviewNotes: reviewNotes?.trim() || "",
            },
          },
          {
            new: true,
            session,
          }
        );

        if (!loan) {
          throw new Error("LOAN_NOT_REVIEWABLE");
        }

        if (action === "approved") {
          const amount =
            approvedAmountPaisa ?? loan.requestedAmountPaisa;

          const rate = interestRateBps ?? 0;

          if (
            !Number.isSafeInteger(amount) ||
            amount <= 0 ||
            amount > loan.requestedAmountPaisa
          ) {
            throw new Error("INVALID_APPROVED_AMOUNT");
          }

          if (
            !Number.isSafeInteger(rate) ||
            rate < 0 ||
            rate > 100000
          ) {
            throw new Error("INVALID_INTEREST_RATE");
          }

          const repayment = calculateEMI(
            amount,
            rate,
            loan.durationMonths
          );

          loan.approvedAmountPaisa = amount;
          loan.interestRateBps = rate;
          loan.monthlyInstallmentPaisa =
            repayment.monthlyInstallmentPaisa;
          loan.totalRepayablePaisa = repayment.totalRepayablePaisa;
          loan.outstandingBalancePaisa = repayment.totalRepayablePaisa;

          await loan.save({ session });
        }

        await createNotification(
          {
            recipient: loan.customer,
            title:
              action === "approved"
                ? "Loan Application Approved"
                : action === "rejected"
                  ? "Loan Application Rejected"
                  : "Loan Application Under Review",
            message:
              action === "approved"
                ? `Your loan application has been approved for ${formatBDT(
                  loan.approvedAmountPaisa!
                )}. It is awaiting disbursement.`
                : action === "rejected"
                  ? `Your loan application was rejected. Reason: ${reviewNotes.trim()}`
                  : "Your loan application is now under staff review.",
            category: "loan",
            relatedLoan: loan._id,
          },
          session
        );

        updatedLoan = loan;
      });

      return res.status(200).json({
        success: true,
        message: `Loan ${action.replace("_", " ")} successfully.`,
        data: updatedLoan,
      });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    console.error("Staff Loan Review Error:", error);

    const message = error instanceof Error ? error.message : "";

    const errors: Record<string, { status: number; message: string }> = {
      LOAN_NOT_REVIEWABLE: {
        status: 409,
        message: "This loan is no longer available for review.",
      },
      INVALID_APPROVED_AMOUNT: {
        status: 400,
        message: "Approved amount must be positive and cannot exceed requested amount.",
      },
      INVALID_INTEREST_RATE: {
        status: 400,
        message: "Interest rate must be between 0 and 1000 percent.",
      },
      INVALID_REPAYMENT_CALCULATION: {
        status: 400,
        message: "Loan repayment calculation exceeds safe limits.",
      },
    };

    const known = errors[message];

    return res.status(known?.status || 500).json({
      success: false,
      message: known?.message || "Failed to review loan application.",
    });
  }
});

// DISBURSE APPROVED LOAN
router.post("/:id/disburse", async (req: AuthenticatedRequest, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const id = String(req.params.id);
    const staffId = req.authUser?.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid loan ID.",
      });
    }

    if (!staffId || !mongoose.Types.ObjectId.isValid(staffId)) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    let result: any = null;

    await session.withTransaction(async () => {
      const loan = await Loan.findOne({
        _id: id,
        status: "approved",
        disbursedAt: null,
      }).session(session);

      if (!loan) {
        throw new Error("LOAN_NOT_READY");
      }

      if (!loan.disbursementAccount) {
        throw new Error("DISBURSEMENT_ACCOUNT_MISSING");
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
        { $set: { balancePaisa: balanceAfter } },
        { new: true, session }
      );

      if (!updatedAccount) {
        throw new Error("ACCOUNT_UPDATE_FAILED");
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
            assignedStaff: staffId,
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

      const [transaction] = await Transaction.create(
        [
          {
            transactionId: `LND-${Date.now()}-${randomUUID()}`,
            idempotencyKey: `loan-disbursement-${loan._id}`,
            type: "loan_disbursement",
            senderAccount: null,
            receiverAccount: account._id,
            initiatedBy: staffId,
            amountPaisa: amount,
            feePaisa: 0,
            status: "completed",
            description: `Loan disbursement for loan ${loan._id}`,
            reviewedBy: staffId,
            reviewedAt: new Date(),
            reviewNote: "Loan amount disbursed by bank staff.",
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

      await createNotification(
        {
          recipient: loan.customer,
          title: "Loan Amount Disbursed",
          message: `Your approved loan amount of ${formatBDT(
            amount
          )} has been credited to account ${account.accountNumber}.`,
          category: "loan",
          relatedLoan: loan._id,
          relatedTransaction: transaction._id,
        },
        session
      );

      result = updatedLoan;
    });

    return res.status(200).json({
      success: true,
      message: "Loan amount disbursed successfully.",
      data: result,
    });
  } catch (error) {
    console.error("Staff Loan Disbursement Error:", error);

    const message = error instanceof Error ? error.message : "";

    const errors: Record<string, { status: number; message: string }> = {
      LOAN_NOT_READY: {
        status: 400,
        message: "Only approved and not-yet-disbursed loans can be disbursed.",
      },
      DISBURSEMENT_ACCOUNT_MISSING: {
        status: 400,
        message: "No disbursement account is selected for this loan.",
      },
      INVALID_APPROVED_AMOUNT: {
        status: 400,
        message: "Invalid approved loan amount.",
      },
      ACTIVE_ACCOUNT_NOT_FOUND: {
        status: 404,
        message: "Customer active disbursement account not found.",
      },
      INVALID_RESULTING_BALANCE: {
        status: 400,
        message: "Resulting account balance exceeds safe limits.",
      },
      ACCOUNT_UPDATE_FAILED: {
        status: 409,
        message: "Account balance changed. Please try again.",
      },
      LOAN_ALREADY_DISBURSED: {
        status: 409,
        message: "This loan has already been disbursed.",
      },
    };

    const known = errors[message];

    return res.status(known?.status || 500).json({
      success: false,
      message: known?.message || "Failed to disburse loan amount.",
    });
  } finally {
    await session.endSession();
  }
});

export default router;
