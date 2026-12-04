import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';

const ensureDir = (dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
};

const userStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.cwd(), 'uploads', 'users');
    ensureDir(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const imageFilter = (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (allowed.includes(file.mimetype)) cb(null, true);
  else cb(new Error('Only image files are allowed'), false);
};

export const uploadUserProfile = multer({
  storage: userStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: imageFilter,
});

const ticketStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.cwd(), 'uploads', 'tickets');
    ensureDir(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const BLOCKED_UPLOAD_EXTS = /\.(html?|svg|js|mjs|cjs|php|phtml|exe|dll|bat|cmd|sh|ps1|vbs|jar|scr)$/i;

const safeAttachmentFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (BLOCKED_UPLOAD_EXTS.test(ext) || file.mimetype === 'image/svg+xml' || file.mimetype === 'text/html') {
    return cb(new Error('File type is not permitted for security reasons'), false);
  }
  cb(null, true);
};

export const uploadTicketAttachment = multer({
  storage: ticketStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: safeAttachmentFilter,
});

const officeStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.cwd(), 'uploads', 'offices');
    ensureDir(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

export const uploadOfficeAttachment = multer({
  storage: officeStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: safeAttachmentFilter,
});

// Chat file upload
const chatStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.cwd(), 'uploads', 'chat');
    ensureDir(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const chatFileFilter = (req, file, cb) => {
  const isSafeImage = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp'].includes(file.mimetype);
  const allowedMimes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
    'application/x-zip-compressed',
    'application/x-rar-compressed',
    'application/x-7z-compressed',
    'text/plain',
    'text/csv',
    'application/json',
  ];
  const allowedExts = /\.(jpe?g|png|webp|gif|bmp|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|zip|rar|7z)$/i;

  if (!BLOCKED_UPLOAD_EXTS.test(file.originalname || '') && (isSafeImage || allowedMimes.includes(file.mimetype) || allowedExts.test(file.originalname))) {
    cb(null, true);
  } else {
    cb(new Error('File type not allowed. Supported formats: Images (PNG, JPG, WEBP, GIF), PDF, Word, Excel, PPT, TXT, CSV, ZIP'), false);
  }
};

export const uploadChatAttachment = multer({
  storage: chatStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
  fileFilter: chatFileFilter,
});

// Knowledge base file upload
const knowledgeStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.cwd(), 'uploads', 'knowledge-base');
    ensureDir(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const knowledgeFileFilter = (req, file, cb) => {
  const allowed = [
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'application/x-zip-compressed',
    'text/plain',
  ];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('File type not allowed for knowledge base attachments'), false);
  }
};

export const uploadKnowledgeAttachment = multer({
  storage: knowledgeStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
  fileFilter: knowledgeFileFilter,
});