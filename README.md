# Advanced Digital Banking System – Backend

The backend of the Advanced Digital Banking System is built with **Node.js, Express.js, TypeScript, and MongoDB**. It provides secure REST APIs for customer banking operations, staff management, and administrative activities.

## 🚀 Technologies Used

- **Node.js** – JavaScript runtime
- **Express.js 5** – Backend framework
- **TypeScript** – Type-safe development
- **MongoDB Atlas** – NoSQL database
- **Mongoose** – MongoDB object modeling
- **JWT** – Authentication and authorization
- **bcrypt** – Password hashing
- **CORS** – Cross-origin resource sharing
- **dotenv** – Environment variable management
- **tsx / nodemon** – Development tools

## ✨ Features

### 🔐 Authentication
- User registration
- User login
- JWT-based authentication
- Password hashing
- Role-based authorization
- Account approval workflow

### 👤 Customer Management
- Customer profile management
- Customer account information
- Customer status management
- Customer approval and rejection

### 💳 Account Management
- Create and manage bank accounts
- Savings and other account types
- Account balance management
- Account status management

### 💸 Transaction Management
- Money transfers
- Debit and credit transactions
- Transaction history
- Transaction status tracking
- Balance validation
- Daily transfer limit validation

### 🏦 Banking Requests
- Deposit requests
- Withdrawal requests
- Staff request approval and rejection
- Automatic account balance updates

### 📄 Loan Management
- Loan application management
- Loan review and approval
- Loan rejection
- Loan disbursement
- EMI calculation

### 💳 Card Management
- Bank card management
- Card status management
- Customer card operations

### 🔔 Notifications
- Customer notifications
- Staff notifications
- Read and unread notification management
- Mark all notifications as read

### 🛡️ Admin Management
- Dashboard statistics
- Customer management
- Account management
- Transaction management
- Loan management
- Card management
- Staff management
- Reports and analytics
- Bank settings

### 👨‍💼 Staff Management
- Staff dashboard
- Pending banking requests
- Deposit and withdrawal review
- Loan management
- Transaction history
- Staff profile and verification
- Staff notifications
- Staff settings

### 🔒 Security
- JWT authentication middleware
- Role-based route protection
- Password hashing
- Input validation
- Protected API endpoints
- MongoDB transaction sessions for supported banking operations

## 📁 Project Structure

```text
backend/
├── api/
│   └── index.ts
├── src/
│   ├