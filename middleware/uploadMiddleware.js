const multer = require("multer");
const path = require("path");
const fs = require("fs");

// Ensure profile uploads directory exists
const uploadDir = "uploads/profile/";
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(
      null,
      file.fieldname + "-" + uniqueSuffix + path.extname(file.originalname)
    );
  },
});

const fileFilter = (req, file, cb) => {
  // Allowed extensions and mimetypes
  const filetypes = /jpeg|jpg|png|webp/;
  
  // Check file extension
  const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
  
  // Check mimetype
  const mimetype = filetypes.test(file.mimetype);

  if (mimetype || extname) {
    return cb(null, true);
  } else {
    cb(new Error("Not an image! Please upload only images."), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 1024 * 1024 * 10, // 10MB limit (better for high-res camera photos)
  },
});

module.exports = upload;
