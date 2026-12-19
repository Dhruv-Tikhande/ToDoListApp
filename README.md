# TaskFlow — Personal To-Do Application

A full-stack, multi-user Personal To-Do Web Application built for the **GetFly Technologies Full-Stack Internship Assignment**. Each user has a private account with backend-enforced task isolation, `Asia/Kolkata` (IST) due-date/time handling, and a modern SaaS dashboard supporting Light and Dark modes.

---

## Project Objectives

- Provide a secure, responsive personal task manager where multiple users can independently manage their own tasks.
- Enforce strict backend user-level authorization so no user can view, edit, complete, or delete another user's tasks.
- Support both local MongoDB and MongoDB Atlas via a single `MONGODB_URI` environment variable.

---

## Key Features

- **User Authentication:** Register, login, logout, and protected routes using JWT stored in HTTP-only cookies with `bcryptjs` password hashing.
- **Session Invalidation:** Changing a password increments the user's `tokenVersion`, immediately invalidating all previously issued tokens.
- **Task Management:** Create, view, edit, delete (with confirmation modal), mark complete (`completedAt` timestamp), and reopen tasks (`completedAt` reset to `null`).
- **Task Details & Timezone:** Every task stores title, description, priority (`low`, `medium`, `high`), due date, and due time interpreted consistently in `Asia/Kolkata` (IST).
- **Task Overviews & Controls:** Dedicated views for **Dashboard**, **All Tasks**, **Pending Tasks**, **Completed Tasks**, **Upcoming Tasks**, and **Overdue Tasks** (completed tasks are never treated as overdue), plus live search, priority filtering, and sorting.
- **Profile Management:** View and update basic profile details (`name`, `email`) and change password.
- **Theme Support:** Persistent Light and Dark mode toggle built with Tailwind CSS.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React.js, Vite, JavaScript, Tailwind CSS, React Router, Lucide Icons |
| **Backend** | Node.js, Express.js, Helmet, CORS, Cookie-Parser |
| **Database** | MongoDB, Mongoose ODM (supports Local MongoDB & MongoDB Atlas) |
| **Authentication** | JWT (HTTP-only cookies), `bcryptjs` |
| **Testing** | Node.js built-in test runner (`node --test`), `mongodb-memory-server` |

---

## Application Architecture & Folder Structure

```text
ToDoList/
├── backend/
│   ├── config/
│   │   └── db.js                 # MongoDB connection (Local & Atlas)
│   ├── controllers/
│   │   ├── authController.js     # Register, login, logout, current user
│   │   ├── profileController.js  # View/update profile, change password
│   │   └── taskController.js     # Task CRUD, stats, toggle, search/filter
│   ├── middleware/
│   │   ├── authMiddleware.js     # JWT cookie verification + tokenVersion check
│   │   └── errorMiddleware.js    # 404 & centralized Mongoose/API error handler
│   ├── models/
│   │   ├── User.js               # User schema + bcrypt pre-save hook
│   │   └── Task.js               # Task schema with user ref & indexes
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── profileRoutes.js
│   │   └── taskRoutes.js
│   ├── tests/
│   │   └── api.test.js           # Automated API & two-user isolation tests
│   ├── utils/
│   │   ├── dateHelpers.js        # Asia/Kolkata (IST) parsing & overdue helpers
│   │   └── generateToken.js      # JWT signing & HTTP-only cookie helpers
│   ├── .env.example
│   ├── app.js
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── src/
│   │   ├── components/           # ConfirmModal, ProtectedRoute, StatsCard, TaskCard, TaskModal, ThemeToggle
│   │   ├── context/              # AuthContext, ThemeContext
│   │   ├── hooks/                # useDebounce
│   │   ├── layouts/              # DashboardLayout (sidebar + responsive drawer)
│   │   ├── pages/                # DashboardPage, LoginPage, ProfilePage, RegisterPage, TasksPage
│   │   ├── services/             # api.js, authService.js, profileService.js, taskService.js
│   │   ├── utils/                # dateUtils.js, priorityUtils.js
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

### 1. Clone & Install Dependencies

```bash
git clone <your-github-repo-url>
cd ToDoList

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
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

> **MongoDB Atlas:** Replace `MONGODB_URI` with your Atlas connection string:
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

### 4. Running Tests & Production Build

```bash
# Run backend API & security tests (uses in-memory MongoDB)
cd backend
npm test

# Build frontend for production
cd ../frontend
npm run build
```

---

## API Overview

### Authentication (`/api/auth`)
- `POST /api/auth/register` — Register a new user and set HTTP-only JWT cookie
- `POST /api/auth/login` — Authenticate user and set HTTP-only JWT cookie
- `POST /api/auth/logout` — Clear JWT cookie
- `GET /api/auth/me` — Get current authenticated user *(Protected)*

### Profile (`/api/profile`) *(Protected)*
- `GET /api/profile` — Get current user profile
- `PUT /api/profile` — Update `name` and/or `email`
- `PUT /api/profile/password` — Verify current password, update password, and invalidate prior tokens

### Tasks (`/api/tasks`) *(Protected & Ownership-Enforced)*
- `GET /api/tasks/stats` — Get task counts (`total`, `pending`, `completed`, `overdue`, `upcoming`) and recent activity
- `GET /api/tasks` — List user's tasks with `status`, `priority`, `search`, `sortBy`, and `order` query parameters
- `POST /api/tasks` — Create a new task
- `GET /api/tasks/:id` — Get a single task owned by the user
- `PUT /api/tasks/:id` — Update a task owned by the user
- `PATCH /api/tasks/:id/toggle` — Toggle completion status (`completedAt` set/reset)
- `DELETE /api/tasks/:id` — Delete a task owned by the user

---

## Authentication & User Privacy

1. Passwords are never stored in plain text; `User.js` hashes passwords with `bcryptjs` (salt rounds: `12`) before saving.
2. Authentication tokens are signed with `JWT_SECRET` and delivered via `HttpOnly` cookies (`SameSite=Lax` in development, `SameSite=None; Secure` in production).
3. Every task stores a `user` `ObjectId` reference derived exclusively from the verified JWT (`req.user._id`)—never from the request body.
4. Every task query (`findOne`, `findOneAndDelete`, `countDocuments`, `find`) includes `{ user: req.user._id }`, ensuring User A can never view, modify, complete, or delete User B's tasks.

---

## Screenshots

Add screenshots of the running application to the `screenshots/` directory and link them here:

- `screenshots/dashboard-light.png`
- `screenshots/dashboard-dark.png`
- `screenshots/tasks-view.png`
