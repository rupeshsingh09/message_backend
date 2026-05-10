const express = require("express");
const { 
  sendMessage, 
  getMessages, 
  clearChat, 
  uploadFile, 
  searchMessages, 
  deleteMessage, 
  getUnreadCounts,
  getChatList
} = require("../controllers/messageController");
const { protect } = require("../middleware/authMiddleware");
const { validateMessage } = require("../middleware/validationMiddleware");
const chatUpload = require("../middleware/chatUploadMiddleware");

const router = express.Router();

router.post("/send", protect, validateMessage, sendMessage);
router.get("/:sender/:receiver", protect, getMessages);
router.delete("/clear/:receiverId", protect, clearChat);

// New Routes with Multer error handling
router.post("/upload", protect, (req, res, next) => {
  chatUpload.any()(req, res, (err) => {
    if (err) {
      console.error("\n--- [MULTER ERROR] ---");
      console.error("Error:", err.message);
      return res.status(400).json({ success: false, message: err.message });
    }
    next();
  });
}, uploadFile);

router.get("/search", protect, searchMessages);
router.delete("/delete/:messageId", protect, deleteMessage);
router.get("/unread-counts/all", protect, getUnreadCounts);
router.get("/chat-list", protect, getChatList);

module.exports = router;

