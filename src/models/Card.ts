
import { Schema, model, models, type InferSchemaType } from "mongoose";

const cardSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    linkedAccount: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true,
    },

    cardHolderName: {
      type: String,
      required: true,
      trim: true,
    },

    cardType: {
      type: String,
      enum: ["debit", "credit"],
      required: true,
    },

    cardNetwork: {
      type: String,
      enum: ["visa", "mastercard"],
      default: "visa",
    },

    cardNumberLast4: {
      type: String,
      required: true,
      minlength: 4,
      maxlength: 4,
    },

    expiryMonth: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
    },

    expiryYear: {
      type: Number,
      required: true,
    },

    cardStatus: {
      type: String,
      enum: ["pending", "active", "blocked", "expired", "cancelled"],
      default: "pending",
      index: true,
    },

    dailyLimitPaisa: {
      type: Number,
      default: 5000000,
      min: 0,
    },

    monthlyLimitPaisa: {
      type: Number,
      default: 100000000,
      min: 0,
    },

    creditLimitPaisa: {
      type: Number,
      default: 0,
      min: 0,
    },

    availableCreditPaisa: {
      type: Number,
      default: 0,
      min: 0,
    },

    pinHash: {
      type: String,
      select: false,
    },

    issuedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

cardSchema.index({ owner: 1, cardType: 1 });
cardSchema.index({ linkedAccount: 1 });

export type Card = InferSchemaType<typeof cardSchema>;

const CardModel = models.Card || model("Card", cardSchema);

export default CardModel;
