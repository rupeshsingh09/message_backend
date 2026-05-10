require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const http = require("http");
const { Server } = require("socket.io");
const connectDB = require("./config/db");
const { errorHandler, notFound } = require("./middleware/errorMiddleware");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const messageRoutes = require("./routes/messageRoutes");
const chatRoutes = require("./routes/chatRoutes");
const socketHandler = require("./socket/socketHandler");

// ─────────────────────────────────────────────
//  Initialize App & DB
// ─────────────────────────────────────────────
const app = express();

// Connect to Database
connectDB();

// ─────────────────────────────────────────────
//  Middleware
// ─────────────────────────────────────────────
app.use(cors());

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// 📂 Serve static files
app.use("/uploads", express.static(path.join(__dirname, "uploads")));


// ─────────────────────────────────────────────
//  Routes
// ─────────────────────────────────────────────
app.get("/", (req, res) => {
  res.status(200).json({ message: "Chat API is running... 🚀" });
});

// Test Route (for emulator connectivity check)
app.get("/api/test", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Backend Connected"
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/chats", chatRoutes);

// Error Handling
app.use(notFound);
app.use(errorHandler);

// ─────────────────────────────────────────────
//  Server & Socket Setup
// ─────────────────────────────────────────────
const server = http.createServer(app);

const io = new Server(server, {
  pingTimeout: 60000,
  cors: {
    origin: "*", // 👈 important
    methods: ["GET", "POST"],
  },
});

app.set("io", io);
socketHandler(io);


// ─────────────────────────────────────────────
//  Start Server (🔥 FIX HERE)
// ─────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

// IMPORTANT: Binding to '0.0.0.0' is required for Android Emulator (10.0.2.2) to connect
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
  console.log(`Emulator can connect via http://10.0.2.2:${PORT}/api/test`);
});

// Handle unhandled promise rejections
process.on("unhandledRejection", (err) => {
  console.log(`Error: ${err.message}`);
});