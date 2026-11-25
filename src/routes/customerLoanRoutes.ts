
import { Router, type Response } from "express";
import mongoose from "mongoose";
import Loan from "../models/Loan";
import Account from "../models/Account";
import { randomUUID } from "crypto";
import Transaction from "../models/Transaction";
import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";
import { createNotification } from "../services/notificationService";

const router = Router();

router.use(authenticateToken);

// Customer access only
router.use((req: AuthenticatedRequest, res: Response, next) => {
  if (req.authUser?.role !== "customer") {
    res.status(403).json({
      success: false,
      message: "Customer access required.",
    });
    return;
  }

  next();
});

const formatBDT = (paisa: number) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    minimumFractionDigits: 2,
  }).format(paisa / 100);

// ---------------- APPLY FOR LOAN ----------------

router.post("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customerId = req.authUser?.userId;

    if (!customerId) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const {
      disbursementAccount,
      loanType,
      requestedAmountPaisa,
      durationMonths,
      monthlyIncomePaisa,
      employmentStatus,
      applicationDescription,
    } = req.body;

    const allowedLoanTypes = [
      "personal",
      "business",
      "education",
      "home",
      "other",
    ];

    const allowedEmploymentStatuses = [
      "salaried",
      "self_employed",
      "business_owner",
      "unemployed",
      "other",
    ];

    if (!allowedLoanTypes.includes(loanType)) {
      res.status(400).json({
        success: false,
        message: "Invalid loan type.",
      });
      return;
    }

    if (
      !Number.isSafeInteger(requestedAmountPaisa) ||
      requestedAmountPaisa <= 0
    ) {
      res.status(400).json({
        success: false,
        message: "Loan amount must be a positive integer in paisa.",
      });
      return;
    }

    if (
      !Number.isInteger(durationMonths) ||
      durationMonths < 1 ||
      durationMonths > 360
    ) {
      res.status(400).json({
        success: false,
        message: "Loan duration must be between 1 and 360 months.",
      });
      return;
    }

    if (
      !Number.isSafeInteger(monthlyIncomePaisa) ||
      monthlyIncomePaisa <= 0
    ) {
      res.status(400).json({
        success: false,
        message: "Monthly income must be a positive integer in paisa.",
      });
      return;
    }

    if (!allowedEmploymentStatuses.includes(employmentStatus)) {
      res.status(400).json({
        success: false,
        message: "Invalid employment status.",
      });
      return;
    }

    if (
      applicationDescription !== undefined &&
      (typeof applicationDescription !== "string" ||
        applicationDescription.length > 1000)
    ) {
      res.status(400).json({
        success: false,
        message: "Description must be within 1000 characters.",
      });
      return;
    }

    // Verify optional disbursement account belongs to customer
    let accountId: mongoose.Types.ObjectId | null = null;

    if (disbursementAccount) {
      if (!mongoose.Types.ObjectId.isValid(disbursementAccount)) {
        res.status(400).json({
          success: false,
          message: "Invalid disbursement account.",
        });
        return;
      }

      const account = await Account.findOne({
        _id: disbursementAccount,
        owner: customerId,
        accountStatus: "active",
      }).select("_id");

      if (!account) {
        res.status(400).json({
          success: false,
          message: "Active account not found for this customer.",
        });
        return;
      }

      accountId = account._id;
    }

    const loan = await Loan.create({
      customer: customerId,
      disbursementAccount: accountId,
      loanType,
      requestedAmountPaisa,
      durationMonths,
      monthlyIncomePaisa,
      employmentStatus,
      applicationDescription:
        typeof applicationDescription === "string"
          ? applicationDescription.trim()
          : "",
      status: "pending",
    });

    res.status(201).json({
      success: true,
      message: "Loan application submitted successfully.",
      data: loan,
    });
  } catch (error) {
    console.error("Customer Apply Loan Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to submit loan application.",
    });
  }
});

// ---------------- GET MY LOANS ----------------

router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customerId = req.authUser?.userId;

    if (!customerId) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const [loans, total] = await Promise.all([
      Loan.find({ customer: customerId })
        .populate("disbursementAccount", "accountNumber accountType")
        .populate("reviewedBy", "fullName")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Loan.countDocuments({ customer: customerId }),
    ]);

    res.status(200).json({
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
    console.error("Customer Get Loans Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch your loan applications.",
    });
  }
});

// ---------------- REPAY LOAN ----------------

router.post("/:id/repay", async (req: AuthenticatedRequest, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const customerId = req.authUser?.userId;
    const loanId = String(req.params.id);
    const { amountPaisa, paymentAccount } = req.body;

    if (!customerId) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    if (!mongoose.Types.ObjectId.isValid(loanId)) {
      res.status(400).json({
        success: false,
        message: "Invalid loan ID.",
      });
      return;
    }

    if (!Number.isSafeInteger(amountPaisa) || amountPaisa <= 0) {
      res.status(400).json({
        success: false,
        message: "Payment amount must be a positive integer in paisa.",
      });
      return;
    }

    if (!mongoose.Types.ObjectId.isValid(paymentAccount)) {
      res.status(400).json({
        success: false,
        message: "Please select a valid payment account.",
      });
      return;
    }

    let updatedLoan: any = null;

    await session.withTransaction(async () => {
      const loan = await Loan.findOne({
        _id: loanId,
        customer: customerId,
        status: "active",
        disbursedAt: { $ne: null },
      }).session(session);

      if (!loan) {
        throw new Error("ACTIVE_LOAN_NOT_FOUND");
      }

      const outstanding = loan.outstandingBalancePaisa;

      if (!Number.isSafeInteger(outstanding) || outstanding <= 0) {
        throw new Error("NO_OUTSTANDING_BALANCE");
      }

      if (amountPaisa > outstanding) {
        throw new Error("PAYMENT_EXCEEDS_OUTSTANDING");
      }

      const account = await Account.findOne({
        _id: paymentAccount,
        owner: customerId,
        accountStatus: "active",
      }).session(session);

      if (!account) {
        throw new Error("PAYMENT_ACCOUNT_NOT_FOUND");
      }

      const balanceBefore = account.balancePaisa;

      if (balanceBefore < amountPaisa) {
        throw new Error("INSUFFICIENT_BALANCE");
      }

      const balanceAfter = balanceBefore - amountPaisa;

      const accountUpdate = await Account.updateOne(
        {
          _id: account._id,
          owner: customerId,
          accountStatus: "active",
          balancePaisa: { $gte: amountPaisa },
        },
        {
          $inc: { balancePaisa: -amountPaisa },
        },
        { session }
      );

      if (accountUpdate.modifiedCount !== 1) {
        throw new Error("INSUFFICIENT_BALANCE");
      }

      const newOutstanding = outstanding - amountPaisa;

      const loanUpdate = await Loan.updateOne(
        {
          _id: loan._id,
          customer: customerId,
          status: "active",
          outstandingBalancePaisa: outstanding,
        },
        {
          $set: {
            outstandingBalancePaisa: newOutstanding,
            ...(newOutstanding === 0
              ? {
                status: "completed",
                completedAt: new Date(),
              }
              : {}),
          },
        },
        { session }
      );

      if (loanUpdate.modifiedCount !== 1) {
        throw new Error("LOAN_PAYMENT_CONFLICT");
      }

      const transactionId = randomUUID();

      const [repaymentTransaction] = await Transaction.create(
        [
          {
            transactionId,
            idempotencyKey: `loan-repayment-${transactionId}`,
            type: "loan_repayment",
            senderAccount: account._id,
            initiatedBy: customerId,
            amountPaisa,
            feePaisa: 0,
            status: "completed",
            description: `Loan repayment for loan ${loan._id}`,
            entries: [
              {
                account: account._id,
                direction: "debit",
                amountPaisa,
                balanceBeforePaisa: balanceBefore,
                balanceAfterPaisa: balanceAfter,
              },
            ],
          },
        ],
        { session }
      );

      // Create notification inside the same database transaction
      await createNotification(
        {
          recipient: loan.customer,
          title:
            newOutstanding === 0
              ? "Loan Fully Repaid"
              : "Loan Repayment Successful",
          message:
            newOutstanding === 0
              ? `Your loan repayment of ${formatBDT(amountPaisa)} was successful. Congratulations! Your loan is now fully paid.`
              : `Your loan repayment of ${formatBDT(amountPaisa)} was successful. Remaining loan balance: ${formatBDT(newOutstanding)}.`,
          category: "loan",
          relatedLoan: loan._id,
          relatedTransaction: repaymentTransaction._id,
        },
        session
      );

      updatedLoan = {
        loanId: loan._id,
        paymentAmountPaisa: amountPaisa,
        remainingBalancePaisa: newOutstanding,
        loanStatus: newOutstanding === 0 ? "completed" : "active",
        accountBalancePaisa: balanceAfter,
        transactionId,
      };
    });

    res.status(200).json({
      success: true,
      message: "Loan repayment completed successfully.",
      data: updatedLoan,
    });
  } catch (error) {
    console.error("Customer Loan Repayment Error:", error);

    const errorMessage =
      error instanceof Error ? error.message : "";

    const errors: Record<string, { status: number; message: string }> = {
      ACTIVE_LOAN_NOT_FOUND: {
        status: 404,
        message: "Active loan not found or loan has not been disbursed.",
      },
      NO_OUTSTANDING_BALANCE: {
        status: 400,
        message: "This loan has no outstanding balance.",
      },
      PAYMENT_EXCEEDS_OUTSTANDING: {
        status: 400,
        message: "Payment cannot exceed the outstanding loan balance.",
      },
      PAYMENT_ACCOUNT_NOT_FOUND: {
        status: 404,
        message: "Active payment account not found.",
      },
      INSUFFICIENT_BALANCE: {
        status: 400,
        message: "Insufficient account balance.",
      },
      LOAN_PAYMENT_CONFLICT: {
        status: 409,
        message: "Loan payment conflict. Please try again.",
      },
    };

    const knownError = errors[errorMessage];

    res.status(knownError?.status || 500).json({
      success: false,
      message: knownError?.message || "Failed to process loan repayment.",
    });
  } finally {
    await session.endSession();
  }
});

// ---------------- GET MY SINGLE LOAN ----------------

router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customerId = req.authUser?.userId;
    const id = String(req.params.id);

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid loan ID.",
      });
      return;
    }

    const loan = await Loan.findOne({
      _id: id,
      customer: customerId,
    })
      .populate("disbursementAccount", "accountNumber accountType")
      .populate("reviewedBy", "fullName")
      .lean();

    if (!loan) {
      res.status(404).json({
        success: false,
        message: "Loan application not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: loan,
    });
  } catch (error) {
    console.error("Customer Get Loan Details Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch loan details.",
    });
  }
});

export default router;
