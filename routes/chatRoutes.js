const express = require("express");
const { clearAllChats } = require("../controllers/messageController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

// @route   DELETE /api/chats/clear
// @desc    Delete all messages for the logged-in user
// @access  Protected
router.delete("/clear", protect, clearAllChats);

module.exports = router;
