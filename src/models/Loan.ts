
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const loanSchema = new Schema(
  {
    customer: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    disbursementAccount: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      default: null,
    },

    loanType: {
      type: String,
      enum: ["personal", "business", "education", "home", "other"],
      required: true,
    },

    requestedAmountPaisa: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Loan amount must be an integer in paisa",
      },
    },

    durationMonths: {
      type: Number,
      required: true,
      min: 1,
      max: 360,
      validate: {
        validator: Number.isInteger,
        message: "Duration must be a whole number of months",
      },
    },

    monthlyIncomePaisa: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Monthly income must be an integer in paisa",
      },
    },

    employmentStatus: {
      type: String,
      enum: [
        "salaried",
        "self_employed",
        "business_owner",
        "unemployed",
        "other",
      ],
      required: true,
    },

    applicationDescription: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    status: {
      type: String,
      enum: [
        "pending",
        "under_review",
        "approved",
        "rejected",
        "active",
        "completed",
      ],
      default: "pending",
      required: true,
      index: true,
    },

    assignedStaff: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    reviewNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    approvedAmountPaisa: {
      type: Number,
      default: null,
      min: 0,
    },

    // Annual interest rate in basis points (100 bps = 1%)
    interestRateBps: {
      type: Number,
      default: null,
      min: 0,
    },

    totalRepayablePaisa: {
      type: Number,
      default: null,
      min: 0,
    },

    outstandingBalancePaisa: {
      type: Number,
      default: null,
      min: 0,
    },

    monthlyInstallmentPaisa: {
      type: Number,
      default: null,
      min: 0,
    },

    disbursedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

loanSchema.index({
  customer: 1,
  createdAt: -1,
});

loanSchema.index({
  status: 1,
  createdAt: -1,
});

export type LoanDocument =
  InferSchemaType<typeof loanSchema>;

const Loan =
  models.Loan || model("Loan", loanSchema);

export default Loan;
