
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const accountSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    accountNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    accountType: {
      type: String,
      enum: ["savings", "current", "business"],
      required: true,
    },

    balancePaisa: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Balance must be a valid integer in paisa",
      },
    },

    currency: {
      type: String,
      enum: ["BDT"],
      default: "BDT",
    },

    accountStatus: {
      type: String,
      enum: ["active", "frozen", "blocked", "closed"],
      default: "active",
    },

    minimumBalancePaisa: {
      type: Number,
      default: 0,
      min: 0,
    },

    dailyTransferLimitPaisa: {
      type: Number,
      default: null,
      min: 0,
    },

    singleTransferLimitPaisa: {
      type: Number,
      default: null,
      min: 0,
    },

    isPrimary: {
      type: Boolean,
      default: false,
    },

    branchName: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export type AccountDocument =
  InferSchemaType<typeof accountSchema>;

const Account =
  models.Account || model("Account", accountSchema);

export default Account;
