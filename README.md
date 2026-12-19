# TaskFlow — Personal To-Do Application

A full-stack, multi-user Personal To-Do Web Application built for the **GetFly Technologies Full-Stack Internship Assignment**. Each user has an isolated workspace with backend-enforced ownership, `Asia/Kolkata` (IST) due-date/time handling, Calendar & Kanban views, Tags & Subtasks, Productivity Analytics, In-App Task Reminders, and a Pomodoro Focus Timer.

---

## Key Features

- **User Authentication:** Register, login, logout, and protected routes using JWT stored in HTTP-only cookies with `bcryptjs` password hashing and `tokenVersion` invalidation on password changes.
  - *Note on Email OTP Verification:* Active OTP verification is currently **inactive** so users can register and log in directly without external email credentials. The reusable Nodemailer OTP email HTML/plain-text template is retained in [emailService.js](backend/utils/emailService.js) for future activation.
- **Task Management & Recurring Tasks:** Create, view, edit, delete (with confirmation modal), mark complete (`completedAt`), and reopen tasks (`completedAt: null`). Supports daily, weekly, monthly (with month-end clamping), and custom-interval recurring tasks with atomic, idempotent next-occurrence generation on completion.
- **Calendar View:** Month, Week, and Day views in `Asia/Kolkata` (IST) with Previous/Next/Today navigation, priority & overdue indicators, click-to-edit tasks, click-to-create on any date, and an Unscheduled Tasks section.
- **Kanban Board:** Three-column board (`To Do`, `In Progress`, `Completed`) with drag-and-drop and accessible status selectors, keeping `status`, `isCompleted`, and `completedAt` synchronized.
- **Tags & Subtasks:** Personal color-coded tags (CRUD, duplicate prevention, task filtering) and embedded subtasks with progress bars and inline toggling.
- **Productivity Analytics:** User-scoped charts (`7d`, `30d`, `All Time`) built with Recharts showing daily created vs. completed tasks, priority distribution, focus time trends, completion rate, and completion history.
- **Task Reminders & In-App Notifications:** Configure IST reminder date/time per task. A `node-cron` background scheduler atomically claims due reminders from MongoDB, recovers stuck `processing` records, retries failures up to 3 times, and delivers in-app notifications (mark read, mark all read, dismiss).
- **Pomodoro Focus Timer:** Timestamp-accurate Focus (25m), Short Break (5m), and Long Break (15m) timer that survives page refresh and navigation, links sessions to tasks, and saves completed sessions to MongoDB.
- **Theme & Responsiveness:** Persistent Light and Dark mode toggle built with Tailwind CSS.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, JavaScript, Tailwind CSS v4, React Router, Recharts, Lucide Icons |
| **Backend** | Node.js, Express.js, Helmet, CORS, Cookie-Parser, `node-cron`, Nodemailer |
| **Database** | MongoDB, Mongoose ODM (supports Local MongoDB & MongoDB Atlas) |
| **Authentication** | JWT (HTTP-only cookies), `bcryptjs` |
| **Testing** | Node.js built-in test runner (`node --test`), `mongodb-memory-server` |

---

## Project Structure

```text
ToDoList/
├── backend/
│   ├── config/db.js                  # MongoDB connection (Local & Atlas)
│   ├── controllers/
│   │   ├── analyticsController.js    # User-scoped productivity analytics
│   │   ├── authController.js         # Register, login, logout, current user
│   │   ├── focusController.js        # Pomodoro focus session persistence
│   │   ├── notificationController.js # In-app reminder notifications
│   │   ├── profileController.js      # View/update profile, change password
│   │   ├── tagController.js          # Personal tags CRUD
│   │   └── taskController.js         # Task CRUD, Kanban, recurrence, subtasks
│   ├── middleware/
│   │   ├── authMiddleware.js         # JWT cookie verification + tokenVersion check
│   │   └── errorMiddleware.js        # 404 & centralized Mongoose/API error handler
│   ├── models/
│   │   ├── FocusSession.js
│   │   ├── Notification.js
│   │   ├── Tag.js
│   │   ├── Task.js
│   │   └── User.js
│   ├── routes/                       # auth, profile, tasks, tags, notifications, analytics, focus
│   ├── tests/api.test.js             # Automated API, security & isolation tests
│   ├── utils/
│   │   ├── dateHelpers.js            # Asia/Kolkata (IST) parsing & overdue helpers
│   │   ├── emailService.js           # Retained inactive OTP email template
│   │   ├── generateToken.js          # JWT signing & HTTP-only cookie helpers
│   │   ├── recurrenceHelpers.js      # IST recurrence math with month-end clamping
│   │   └── reminderScheduler.js      # node-cron atomic reminder processor
│   ├── .env.example
│   ├── app.js
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── src/
│   │   ├── components/               # ConfirmModal, NotificationBell, ProtectedRoute, StatsCard, TagManagerModal, TaskCard, TaskModal, ThemeToggle
│   │   ├── context/                  # AuthContext, ThemeContext, ToastContext
│   │   ├── hooks/                    # useDebounce
│   │   ├── layouts/                  # DashboardLayout
│   │   ├── pages/                    # AnalyticsPage, CalendarPage, DashboardPage, FocusTimerPage, KanbanPage, LoginPage, ProfilePage, RegisterPage, TasksPage
│   │   ├── services/                 # api, authService, taskService, tagService, notificationService, analyticsService, focusService, profileService
│   │   ├── utils/                    # dateUtils, priorityUtils, tagColors
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── screenshots/
├── .gitignore
├── package.json
└── README.md
```

---

## Installation & Setup

### Prerequisites
- Node.js (v18+ recommended; tested on v22.18.0)
- npm
- MongoDB (Local MongoDB instance or a MongoDB Atlas cluster)

### 1. Install Dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 2. Environment Variables

Create `backend/.env` from `backend/.env.example`:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/personal-todo-app
JWT_SECRET=replace_with_a_long_random_secret_key
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
```

> **MongoDB Atlas:** Set `MONGODB_URI` to your Atlas connection string:
> `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/personal-todo-app?retryWrites=true&w=majority`

Create `frontend/.env` from `frontend/.env.example`:

```env
VITE_API_URL=/api
```

### 3. Running Locally

Start the backend (port `5000`):

```bash
cd backend
npm run dev
```

Start the frontend (port `5173` with `/api` proxy to `http://localhost:5000`):

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

### 4. Testing & Production Build

```bash
# Run backend API, security & isolation tests (uses in-memory MongoDB)
cd backend
npm test

# Build frontend for production
cd ../frontend
npm run build
```

---

## Architecture Notes & Known Limitations

- **Authentication & Privacy:** Passwords are hashed with `bcryptjs` (salt rounds: `12`). JWTs are stored in `HttpOnly` cookies. Every task, tag, subtask, notification, focus session, and analytics query is scoped to `req.user._id`.
- **OTP Email Verification (Inactive):** Active OTP verification is disabled; registration and login work directly. The Nodemailer OTP template in `backend/utils/emailService.js` is retained for future activation.
- **Recurring Tasks:** Next occurrences are generated atomically (`nextGenerated` claim) only when a task is completed—never when overdue. Month-end dates (e.g., Jan 31) clamp safely to Feb 28/29.
- **Reminder Scheduling Limitations:** Reminders are stored in MongoDB and polled every minute by `node-cron` inside the Express server. Missed reminders are recovered on server startup, **but reminders are only dispatched while the backend server is running** (no offline push/SMS/email delivery is guaranteed when the server is stopped).

---

## Screenshots

Place screenshots of the running application in the `screenshots/` directory:
- `screenshots/dashboard-light.png`
- `screenshots/dashboard-dark.png`
- `screenshots/calendar-view.png`
- `screenshots/kanban-board.png`
- `screenshots/analytics.png`
