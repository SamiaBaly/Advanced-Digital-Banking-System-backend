
import { Router, type Request, type Response } from "express";
import { randomInt } from "crypto";
import User from "../models/User";
import Account from "../models/Account";
import { authenticateToken, requireAdmin } from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireAdmin);

// Generate a unique 12-digit account number
const generateAccountNumber = async (): Promise<string> => {
  for (let attempt = 0; attempt < 20; attempt++) {
    const accountNumber = String(
      randomInt(100000000000, 999999999999)
    );

    const existingAccount = await Account.exists({ accountNumber });

    if (!existingAccount) {
      return accountNumber;
    }
  }

  throw new Error("Unable to generate a unique account number.");
};

// Create a default savings account if customer does not already have one
const createSavingsAccountIfMissing = async (customerId: string) => {
  const existingAccount = await Account.findOne({
    owner: customerId,
  });

  if (existingAccount) {
    return existingAccount;
  }

  const accountNumber = await generateAccountNumber();

  const accountCount = await Account.countDocuments({
    owner: customerId,
  });

  return Account.create({
    owner: customerId,
    accountNumber,
    accountType: "savings",
    balancePaisa: 0,
    currency: "BDT",
    accountStatus: "active",
    minimumBalancePaisa: 0,
    isPrimary: accountCount === 0,
    branchName: null,
  });
};

// Get all customers with search and pagination
router.get("/", async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();

    const filter: Record<string, unknown> = {
      role: "customer",
    };

    if (search) {
      filter.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { phone: { $regex: search, $options: "i" } },
      ];
    }

    if (["pending", "active", "inactive", "blocked"].includes(status)) {
      filter.userStatus = status;
    }

    const [customers, total] = await Promise.all([
      User.find(filter)
        .select("-passwordHash -transactionPinHash")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      message: "Customers retrieved successfully.",
      data: {
        customers,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error("Get customers error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve customers.",
    });
  }
});

// Approve customer and automatically create a savings account
router.post("/:id/approve", async (req: Request, res: Response) => {
  try {
    const customer = await User.findOne({
      _id: req.params.id,
      role: "customer",
    });

    if (!customer) {
      res.status(404).json({
        success: false,
        message: "Customer not found.",
      });
      return;
    }

    if (customer.userStatus === "blocked") {
      res.status(400).json({
        success: false,
        message: "Blocked customers cannot be approved.",
      });
      return;
    }

    const account = await createSavingsAccountIfMissing(
      customer._id.toString()
    );

    customer.userStatus = "active";
    await customer.save();

    const updatedCustomer = await User.findById(customer._id)
      .select("-passwordHash -transactionPinHash")
      .lean();

    res.status(200).json({
      success: true,
      message: "Customer approved and savings account created successfully.",
      data: {
        customer: updatedCustomer,
        account,
      },
    });
  } catch (error) {
    console.error("Approve customer error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to approve customer.",
    });
  }
});

// Reject customer
router.post("/:id/reject", async (req: Request, res: Response) => {
  try {
    const customer = await User.findOneAndUpdate(
      {
        _id: req.params.id,
        role: "customer",
      },
      {
        $set: { userStatus: "inactive" },
      },
      {
        new: true,
        runValidators: true,
      }
    ).select("-passwordHash -transactionPinHash");

    if (!customer) {
      res.status(404).json({
        success: false,
        message: "Customer not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Customer registration rejected successfully.",
      data: customer,
    });
  } catch (error) {
    console.error("Reject customer error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to reject customer.",
    });
  }
});

// Get customer details
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const customer = await User.findOne({
      _id: req.params.id,
      role: "customer",
    })
      .select("-passwordHash -transactionPinHash")
      .lean();

    if (!customer) {
      res.status(404).json({
        success: false,
        message: "Customer not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Customer details retrieved successfully.",
      data: customer,
    });
  } catch (error) {
    console.error("Get customer details error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve customer details.",
    });
  }
});

// Update customer status
router.patch("/:id/status", async (req: Request, res: Response) => {
  try {
    const { userStatus } = req.body;

    if (!["active", "inactive", "blocked"].includes(userStatus)) {
      res.status(400).json({
        success: false,
        message: "Invalid customer status.",
      });
      return;
    }

    const existingCustomer = await User.findOne({
      _id: req.params.id,
      role: "customer",
    });

    if (!existingCustomer) {
      res.status(404).json({
        success: false,
        message: "Customer not found.",
      });
      return;
    }

    if (
      existingCustomer.userStatus === "pending" &&
      userStatus === "active"
    ) {
      res.status(400).json({
        success: false,
        message: "Please use the approve endpoint to approve pending customers.",
      });
      return;
    }

    if (userStatus === "active") {
      await createSavingsAccountIfMissing(existingCustomer._id.toString());
    }

    existingCustomer.userStatus = userStatus;
    await existingCustomer.save();

    const customer = await User.findById(existingCustomer._id)
      .select("-passwordHash -transactionPinHash")
      .lean();

    res.status(200).json({
      success: true,
      message: "Customer status updated successfully.",
      data: customer,
    });
  } catch (error) {
    console.error("Update customer status error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update customer status.",
    });
  }
});

export default router;
