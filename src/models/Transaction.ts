
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

// Account-wise ledger entry
const transactionEntrySchema = new Schema(
  {
    account: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true,
    },

    direction: {
      type: String,
      enum: ["debit", "credit"],
      required: true,
    },

    amountPaisa: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) =>
          Number.isSafeInteger(value),
        message: "Amount must be an integer in paisa",
      },
    },

    balanceBeforePaisa: {
      type: Number,
      required: true,
      min: 0,
    },

    balanceAfterPaisa: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const transactionSchema = new Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
    },

    type: {
      type: String,
      enum: [
        "deposit",
        "withdrawal",
        "fund_transfer",
        "loan_disbursement",
        "loan_repayment",
      ],
      required: true,
    },

    senderAccount: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      default: null,
    },

    receiverAccount: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      default: null,
    },

    initiatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    amountPaisa: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) =>
          Number.isSafeInteger(value),
        message: "Amount must be an integer in paisa",
      },
    },

    feePaisa: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: (value: number) =>
          Number.isSafeInteger(value),
        message: "Fee must be an integer in paisa",
      },
    },

    status: {
      type: String,
      enum: [
        "pending",
        "completed",
        "failed",
        "reversed",
        "rejected",
      ],
      default: "pending",
      required: true,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    reviewNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    entries: {
      type: [transactionEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Account-wise transaction history index
transactionSchema.index({
  "entries.account": 1,
  createdAt: -1,
});

export type TransactionDocument =
  InferSchemaType<typeof transactionSchema>;

const Transaction =
  models.Transaction ||
  model("Transaction", transactionSchema);

export default Transaction;
