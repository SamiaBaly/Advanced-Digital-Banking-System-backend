
import mongoose, { type ClientSession } from "mongoose";
import Notification from "../models/Notification";

export type NotificationCategory =
  | "transaction"
  | "deposit"
  | "withdrawal"
  | "loan"
  | "security"
  | "system";

interface CreateNotificationInput {
  recipient: string | mongoose.Types.ObjectId;
  title: string;
  message: string;
  category: NotificationCategory;
  relatedTransaction?: string | mongoose.Types.ObjectId | null;
  relatedLoan?: string | mongoose.Types.ObjectId | null;
}

export const createNotification = async (
  input: CreateNotificationInput,
  session?: ClientSession
) => {
  const notification = new Notification({
    recipient: input.recipient,
    title: input.title,
    message: input.message,
    category: input.category,
    relatedTransaction: input.relatedTransaction ?? null,
    relatedLoan: input.relatedLoan ?? null,
  });

  if (session) {
    await notification.save({ session });
  } else {
    await notification.save();
  }

  return notification;
};
