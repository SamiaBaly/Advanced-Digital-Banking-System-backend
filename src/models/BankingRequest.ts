
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const bankingRequestSchema = new Schema(
  {
    customer: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    account: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true,
      index: true,
    },

    requestType: {
      type: String,
      enum: ["deposit", "withdrawal"],
      required: true,
    },

    amountPaisa: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) =>
          Number.isSafeInteger(value),
        message: "Amount must be a valid integer in paisa",
      },
    },

    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      required: true,
      index: true,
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

    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

bankingRequestSchema.index({
  status: 1,
  createdAt: -1,
});

export type BankingRequestDocument =
  InferSchemaType<typeof bankingRequestSchema>;

const BankingRequest =
  models.BankingRequest ||
  model("BankingRequest", bankingRequestSchema);

export default BankingRequest;
