
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const bankSettingsSchema = new Schema(
  {
    settingsKey: {
      type: String,
      default: "global",
      unique: true,
      immutable: true,
    },

    dailyTransferLimitPaisa: {
      type: Number,
      required: true,
      default: 50000000,
      min: 0,
      validate: Number.isSafeInteger,
    },

    maxSingleTransactionPaisa: {
      type: Number,
      required: true,
      default: 10000000,
      min: 0,
      validate: Number.isSafeInteger,
    },

    minimumAccountBalancePaisa: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },

    transferFeePaisa: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },

    allowTransfers: {
      type: Boolean,
      default: true,
    },

    allowNewAccounts: {
      type: Boolean,
      default: true,
    },

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export type BankSettingsDocument =
  InferSchemaType<typeof bankSettingsSchema>;

const BankSettings =
  models.BankSettings ||
  model("BankSettings", bankSettingsSchema);

export default BankSettings;
