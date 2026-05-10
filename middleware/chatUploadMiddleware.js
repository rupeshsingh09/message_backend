const multer = require("multer");
const path = require("path");
const fs = require("fs");

// Ensure directories exist
const directories = ["uploads/images/", "uploads/audio/", "uploads/profile/"];
directories.forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    let dest = "uploads/";
    const isImage = file.fieldname === "image" || 
                    file.fieldname === "profile" || 
                    file.mimetype.startsWith("image/") ||
                    /\.(jpeg|jpg|png|webp)$/i.test(file.originalname);
                    
    const isAudio = file.fieldname === "audio" || 
                    file.mimetype.startsWith("audio/") ||
                    /\.(mp3|wav|m4a|aac|ogg|opus|amr|3gp)$/i.test(file.originalname);

    if (isImage) {
      dest += (file.fieldname === "profile" ? "profile/" : "images/");
    } else if (isAudio) {
      dest += "audio/";
    } else {
      dest += "images/"; // Default
    }
    cb(null, dest);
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
  const isImage = file.fieldname === "image" || 
                  file.fieldname === "profile" || 
                  file.mimetype.startsWith("image/") ||
                  /\.(jpeg|jpg|png|webp)$/i.test(file.originalname);
                  
  const isAudio = file.fieldname === "audio" || 
                  file.mimetype.startsWith("audio/") ||
                  /\.(mp3|wav|m4a|aac|ogg|opus|amr|3gp)$/i.test(file.originalname);

  if (isImage) {
    const filetypes = /jpeg|jpg|png|webp/;
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = filetypes.test(file.mimetype);
    if (mimetype || extname) {
      return cb(null, true);
    }
    cb(new Error("Only images are allowed!"));
  } else if (isAudio) {
    // Support common audio formats
    const filetypes = /mp3|wav|m4a|aac|ogg|opus|amr|3gp/;
    const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
    if (extname || file.mimetype.startsWith("audio/")) {
      return cb(null, true);
    }
    cb(new Error("Only audio files are allowed!"));
  } else {
    cb(null, true);
  }
};

const chatUpload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 1024 * 1024 * 20, // 20MB limit
  },
});

module.exports = chatUpload;
