// ─────────────────────────────────────────────────────────────────────────────
// server.js  –  Application entry point
// Run with:  node server.js   (no extra flags needed)
// ─────────────────────────────────────────────────────────────────────────────

// Suppress harmless mysql2 url.parse() DEP0169 warning
import { fileURLToPath } from 'url';

process.on('warning', (warning) => {
    if (warning && (warning.name === 'DeprecationWarning' || warning.code === 'DEP0169' || warning.message?.includes('url.parse'))) {
        return;
    }
});

import fs from 'fs';

// Global error safety net with persistent crash logging
process.on('uncaughtException', (err) => {
    const msg = `[${new Date().toISOString()}] 🚨 Uncaught Exception: ${err?.stack || err?.message || err}\n`;
    try { fs.appendFileSync('crash.log', msg); } catch (_) {}
    console.error(msg);
});

process.on('unhandledRejection', (reason, promise) => {
    const msg = `[${new Date().toISOString()}] 🚨 Unhandled Rejection: ${reason?.stack || reason?.message || JSON.stringify(reason) || reason}\n`;
    try { fs.appendFileSync('crash.log', msg); } catch (_) {}
    console.error(msg);
});
process.on('SIGTERM', () => { stopSlaMonitor(); process.exit(0); });
process.on('SIGINT', () => { stopSlaMonitor(); process.exit(0); });

import net from 'net';
import { exec } from 'child_process';
import util from 'util';
const execPromise = util.promisify(exec);

// 1. Load environment variables first so every subsequent import can read them.
import './config/env.js';

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { setIo } from './services/socketService.js';
import { startNoticeScheduler } from './services/noticeScheduler.js';
import { startSlaMonitor, stopSlaMonitor } from './services/slaMonitorService.js';
import { runAutoMigrations } from './services/migrationService.js';
import { getEmailStatus } from './services/emailService.js';

// ── Config & infrastructure ──────────────────────────────────────────────────
import pool from './config/db.js';

// ── Route modules ────────────────────────────────────────────────────────────
import authRoutes from './routes/authRoutes.js';
import ticketRoutes from './routes/ticketRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import noticeRoutes from './routes/noticeRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import knowledgeRoutes from './routes/knowledgeRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import userRoutes from './routes/userRoutes.js';
import departmentRoutes from './routes/departmentRoutes.js';
import matrixRoutes from './routes/matrixRoutes.js';
import tenantRoutes from './routes/tenantRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import slaRoutes from './routes/slaRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import { authenticate } from './middleware/authMiddleware.js';
import { sendDirectEmail as sendDirectEmailHandler } from './controllers/userController.js';

// ── Error-handling middleware ────────────────────────────────────────────────
import { notFound, errorHandler } from './middleware/errorMiddleware.js';

// ── Terminal Styling Utility (ANSI Formatting) ──────────────────────────────
const c = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    green: '\x1b[32m',
    cyan: '\x1b[36m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    magenta: '\x1b[35m',
    gray: '\x1b[90m',
    white: '\x1b[37m',
    red: '\x1b[31m',
};

// ─────────────────────────────────────────────────────────────────────────────
// 2. Verify MySQL connection & run auto migrations before binding to the port
// ─────────────────────────────────────────────────────────────────────────────
function checkTcpPort(host, port, timeoutMs = 800) {
    return new Promise((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(timeoutMs);
        socket.once('connect', () => {
            socket.destroy();
            resolve(true);
        });
        socket.once('timeout', () => {
            socket.destroy();
            resolve(false);
        });
        socket.once('error', () => {
            socket.destroy();
            resolve(false);
        });
        socket.connect(port, host);
    });
}

async function connectDB() {
    const MAX_RETRIES = 10;
    const RETRY_DELAY_MS = 2000;
    let autoSwitched = false;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            if (attempt === 1 && pool.switchTarget && !autoSwitched) {
                const curCfg = pool.getActiveDbConfig ? pool.getActiveDbConfig() : null;
                const curTarget = (curCfg?.target || process.env.DB_TARGET || 'xampp').toLowerCase();
                const curPort = curCfg?.port || (curTarget === 'docker' ? 3307 : 3306);
                const curHost = curCfg?.host || '127.0.0.1';

                const isCurOpen = await checkTcpPort(curHost, curPort);
                if (!isCurOpen) {
                    const altTarget = curTarget === 'docker' ? 'xampp' : 'docker';
                    const altCfg = pool.resolveDbConfig(altTarget);
                    const isAltOpen = await checkTcpPort(altCfg.host, altCfg.port);

                    if (isAltOpen) {
                        console.log(`\n  🔄 ${c.cyan}[AUTO-DETECT]${c.reset} ${curTarget.toUpperCase()} on ${curHost}:${curPort} is offline, but ${c.green}${altTarget.toUpperCase()} on ${altCfg.host}:${altCfg.port}${c.reset} is ONLINE!`);
                        console.log(`     Automatically switching connection target to ${c.bold}${altTarget.toUpperCase()}${c.reset}...\n`);
                        pool.switchTarget(altTarget);
                        autoSwitched = true;
                    }
                }
            }

            const connection = await pool.getConnection();
            const activePort = connection.config.port || process.env.DB_PORT || 3306;
            const targetLabel = process.env.DB_TARGET
                ? (process.env.DB_TARGET.toLowerCase() === 'docker' ? 'Docker' : 'XAMPP')
                : (Number(activePort) === 3307 ? 'Docker' : 'MySQL');
            console.log(`  ${c.green}●${c.reset} ${c.bold}[DATABASE]${c.reset}   MySQL connected successfully [${targetLabel}] ${c.dim}(${connection.config.database}@${connection.config.host}:${activePort})${c.reset}`);
            connection.release();

            // Ensure revoked_tokens table exists for scheduled cleanup
            try {
                await pool.query(`
                    CREATE TABLE IF NOT EXISTS revoked_tokens (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        token VARCHAR(500) NOT NULL,
                        expires_at DATETIME NOT NULL,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        INDEX idx_expires_at (expires_at)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
                `);
            } catch (tableErr) {
                console.warn('⚠️  Could not initialize revoked_tokens table:', tableErr.message);
            }

            await runAutoMigrations();
            return; // Successful connection
        } catch (err) {
            if (err.code === 'ER_BAD_DB_ERROR') {
                try {
                    const cfg = pool.getActiveDbConfig ? pool.getActiveDbConfig() : {
                        host: process.env.DB_HOST || '127.0.0.1',
                        port: Number(process.env.DB_PORT || 3306),
                        user: process.env.DB_USER || 'root',
                        password: process.env.DB_PASSWORD || '',
                        database: process.env.DB_NAME || 'helpdesk_db'
                    };
                    const mysqlModule = await import('mysql2/promise');
                    const adminConn = await mysqlModule.default.createConnection({
                        host: cfg.host,
                        port: cfg.port,
                        user: cfg.user,
                        password: cfg.password,
                    });
                    await adminConn.query(`CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
                    await adminConn.end();
                    console.log(`  ${c.green}●${c.reset} ${c.bold}[DATABASE]${c.reset} Database '${cfg.database}' created automatically. Retrying connection...`);
                    continue;
                } catch (createErr) {
                    console.warn('⚠️  Could not auto-create database:', createErr.message);
                }
            }

            if (attempt === 1 && err.message && err.message.includes('ECONNREFUSED')) {
                const isDockerTarget = (process.env.DB_TARGET || '').toLowerCase() === 'docker' || Number(process.env.DB_PORT) === 3307;
                if (isDockerTarget) {
                    console.log(`\n  💡 ${c.cyan}[HINT] Docker MySQL is not responding on 127.0.0.1:3307.${c.reset}`);
                    console.log(`     • Start Docker container: ${c.green}docker compose up -d db${c.reset}`);
                    console.log(`     • Or switch to XAMPP:     ${c.green}npm run dev:xampp${c.reset} (or: node server.js --target=xampp)\n`);
                } else {
                    console.log(`\n  💡 ${c.cyan}[HINT] XAMPP MySQL is not responding on 127.0.0.1:3306.${c.reset}`);
                    console.log(`     • Start MySQL in XAMPP Control Panel (click [Start] beside MySQL)`);
                    console.log(`     • Or run batch script:    ${c.green}C:\\xampp\\mysql_start.bat${c.reset}`);
                    console.log(`     • Or switch to Docker:    ${c.green}npm run dev:docker${c.reset} (or: node server.js --target=docker)\n`);
                }
            }
            if (attempt < MAX_RETRIES) {
                console.warn(`⚠️  Database connection attempt ${attempt}/${MAX_RETRIES} failed (${err.message}). Retrying in ${RETRY_DELAY_MS / 1000}s...`);
                await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
            } else {
                console.error(`❌  MySQL connection failed after ${MAX_RETRIES} attempts:`, err.message);
                process.exit(1);
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Create and configure the Express application
// ─────────────────────────────────────────────────────────────────────────────
const app = express();
app.set('trust proxy', true);

// ── __dirname equivalent for ES modules ─────────────────────────────────────
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ── Security headers (helmet and custom) ──────────────────────────────────────
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "blob:", "*"],
        },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
// Custom header
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.setHeader('X-Custom-Security', 'DMS-Secure');
    next();
});

// Prevent browsers/proxies from caching API GET responses (avoids stale list
// data after create/update/delete/toggle operations).
app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
});

// ── CORS ─────────────────────────────────────────────────────────────────────
const configuredOrigins = (
    process.env.CORS_ORIGINS ||
    process.env.FRONTEND_URL ||
    'https://hdms.sandbox.eitpc,http://127.0.0.1:8091,http://localhost:5173'
)
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const allowedOrigins = new Set([
    'https://hdms.sandbox.eitpc',
    'http://hdms.sandbox.eitpc',
    'http://127.0.0.1:8091',
    'http://localhost:8091',
    'http://localhost',
    'https://localhost',
    'http://localhost:80',
    'http://localhost:5173',
    'https://localhost:5173',
    'http://localhost:5174',
    'https://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
    ...configuredOrigins,
]);

const isAllowedOrigin = (origin, req) => {
    if (!origin) return true;

    const normalizedOrigin = origin.replace(/\/+$/, '');
    if (allowedOrigins.has(normalizedOrigin)) return true;

    // Support sandbox.eitpc deployment domain and subdomains (e.g. https://hdms.sandbox.eitpc)
    if (/^https?:\/\/([a-zA-Z0-9-]+\.)*sandbox\.eitpc(:\d+)?$/i.test(normalizedOrigin)) {
        return true;
    }

    // Support standard IPv4 addresses (LAN, local, and VPS public IPs)
    if (/^https?:\/\/(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(normalizedOrigin)) {
        return true;
    }

    // Check if origin matches Host or X-Forwarded-Host header (Nginx reverse proxy same-origin)
    if (req) {
        const host = req.headers['x-forwarded-host'] || req.headers.host;
        if (host) {
            const originHost = normalizedOrigin.replace(/^https?:\/\//, '');
            if (originHost === host) return true;
            const hostWithoutPort = host.split(':')[0];
            const originHostWithoutPort = originHost.split(':')[0];
            if (hostWithoutPort === originHostWithoutPort) return true;
        }
    }

    // Check configured origins ignoring port if host matches
    for (const conf of allowedOrigins) {
        const confHost = conf.replace(/^https?:\/\//, '').split(':')[0];
        const originHost = normalizedOrigin.replace(/^https?:\/\//, '').split(':')[0];
        if (confHost && confHost === originHost) return true;
    }

    return /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(normalizedOrigin);
};

app.use(
    cors((req, callback) => {
        const origin = req.header('Origin');
        if (isAllowedOrigin(origin, req)) {
            callback(null, {
                origin: true,
                credentials: true,
                methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
                allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
                exposedHeaders: ['Set-Cookie', 'Content-Disposition'],
            });
        } else {
            console.warn(`[CORS] Blocked origin: ${origin} (Host: ${req.headers.host}, FRONTEND_URL: ${process.env.FRONTEND_URL})`);
            callback(new Error('Not allowed by CORS'));
        }
    })
);

// ── Request body parsing ──────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ── Cookie & session parsing ─────────────────────────────────────────────────
app.use(cookieParser());
app.use(
    session({
        secret: process.env.SESSION_SECRET || 'change_me',
        resave: false,
        saveUninitialized: false,
        cookie: {
            secure: 'auto',
            httpOnly: true,
            sameSite: 'lax',
        },
    })
);

// ── Professional Request Logging with Status Lights ────────────────────────
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        const status = res.statusCode;
        const statusLight = status >= 500 ? `${c.red}●${c.reset}`
            : status >= 400 ? `${c.yellow}●${c.reset}`
                : `${c.green}●${c.reset}`;

        const methodColor = req.method === 'GET' ? c.cyan
            : req.method === 'POST' ? c.green
                : req.method === 'DELETE' ? c.red
                    : c.yellow;

        const ts = new Date().toLocaleTimeString();
        console.log(`  ${statusLight} ${methodColor}${req.method.padEnd(6)}${c.reset} ${req.originalUrl.padEnd(38)} ${c.dim}${status} (${duration}ms)${c.reset} ${c.gray}${ts}${c.reset}`);
    });
    next();
});

// ── Rate-limiting on the login endpoint ──────────────────────────────────────
app.use(
    '/api/auth/login',
    rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: 20,
        standardHeaders: true,
        legacyHeaders: false,
        validate: { trustProxy: false },
        message: { success: false, message: 'Too many login attempts, please try again later.' },
    })
);

// ── Root API Info endpoint (GET /api, GET /) ─────────────────────────────────
const apiRootInfo = async (_req, res) => {
    let dbStatus = 'healthy';
    try {
        await pool.query('SELECT 1');
    } catch {
        dbStatus = 'disconnected';
    }
    const ioInstance = app.get('io');

    res.json({
        success: true,
        service: 'DMS Helpdesk API Service',
        message: 'DMS Helpdesk API Service is running and operational',
        version: '1.0.0',
        environment: process.env.NODE_ENV || 'development',
        status: dbStatus === 'healthy' ? 'operational' : 'degraded',
        uptime: `${Math.round(process.uptime())}s`,
        connections: {
            database: dbStatus,
            activeSockets: ioInstance ? ioInstance.engine?.clientsCount || 0 : 0,
        },
        healthCheck: '/api/health',
        endpoints: {
            auth: '/api/auth',
            tickets: '/api/tickets',
            dashboard: '/api/dashboard',
            departments: '/api/departments',
            users: '/api/users',
            tenants: '/api/tenants',
            chat: '/api/chat',
            knowledge: '/api/knowledge',
            notices: '/api/notices',
            feedback: '/api/feedback',
            reports: '/api/reports',
            audit: '/api/audit',
            matrix: '/api/matrix',
            categories: '/api/ticket-categories',
            sla: '/api/sla',
            docs: '/api/docs',
            health: '/api/health',
        },
        timestamp: new Date().toISOString(),
    });
};

app.get(['/api', '/api/'], apiRootInfo);
if (process.env.NODE_ENV !== 'production') {
    app.get('/', apiRootInfo);
}

// ── Health check & Connections checking endpoint ───────────────────────────
app.get(['/health', '/api/health'], async (_req, res) => {
    let dbStatus = 'healthy';
    try {
        await pool.query('SELECT 1');
    } catch {
        dbStatus = 'disconnected';
    }
    const ioInstance = app.get('io');
    const emailStatus = getEmailStatus();
    res.json({
        success: true,
        status: dbStatus === 'healthy' ? 'operational' : 'degraded',
        message: 'DMS Helpdesk API Service is running',
        connections: {
            database: dbStatus,
            activeSockets: ioInstance ? ioInstance.engine?.clientsCount || 0 : 0,
            email: emailStatus,
        },
        uptime: `${Math.round(process.uptime())}s`,
        env: process.env.NODE_ENV || 'development',
        timestamp: new Date().toISOString(),
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Register all API routes
// ─────────────────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/users', userRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/matrix', matrixRoutes);
app.use('/api/tenants', tenantRoutes);
app.use('/api/ticket-categories', categoryRoutes);
app.use('/api/sla', slaRoutes);
app.use('/api/chat', chatRoutes);
app.post('/api/send-email', authenticate, sendDirectEmailHandler);

// ── Interactive API Documentation & OpenAPI Specification ───────────────────
// Accessible at http://localhost:5000/api/docs (or 5005) and /api/docs/openapi.yaml
app.get(['/docs', '/docs/'], (_req, res) => {
    res.redirect('/api/docs');
});

// Trigger automatic browser file download for openapi.yaml
app.get(['/api/docs/download', '/api/docs/download/openapi.yaml'], (_req, res) => {
    const yamlPath = path.join(__dirname, 'docs', 'openapi.yaml');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.download(yamlPath, 'openapi.yaml');
});

// Trigger download of native Postman Collection JSON
app.get(['/api/docs/postman', '/api/docs/download/postman', '/api/docs/DMS_Postman_Collection.json'], (_req, res) => {
    const postmanPath = path.join(__dirname, 'docs', 'DMS_Postman_Collection.json');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.download(postmanPath, 'DMS_Postman_Collection.json');
});

// Serve Swagger UI HTML
app.get(['/api/docs', '/api/docs/'], (_req, res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.sendFile(path.join(__dirname, 'docs', 'index.html'));
});

// Serve raw openapi.yaml specification
app.get(['/api/docs/openapi.yaml', '/api/openapi.yaml', '/openapi.yaml'], (_req, res) => {
    const yamlPath = path.join(__dirname, 'docs', 'openapi.yaml');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
    res.sendFile(yamlPath);
});

// Serve markdown endpoints guide
app.get(['/api/docs/API_ENDPOINTS_GUIDE.md', '/api/API_ENDPOINTS_GUIDE.md'], (_req, res) => {
    const mdPath = path.join(__dirname, 'docs', 'API_ENDPOINTS_GUIDE.md');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.sendFile(mdPath);
});

app.use(
    '/api/docs',
    (req, res, next) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        next();
    },
    express.static(path.join(__dirname, 'docs'))
);

// ─────────────────────────────────────────────────────────────────────────────
// 5. Serve uploaded files as static assets
//    Files uploaded via multer land in  /uploads/tickets  and  /uploads/users.
//    Accessible at  GET /uploads/<subfolder>/<filename>
// ─────────────────────────────────────────────────────────────────────────────
app.use(
    '/uploads',
    (req, res, next) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        next();
    },
    express.static(path.join(process.cwd(), 'uploads')),
    express.static(path.join(__dirname, 'uploads'))
);

// ─────────────────────────────────────────────────────────────────────────────
// 6. In production, serve the compiled frontend from ../frontend/dist
// ─────────────────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
    const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
    if (fs.existsSync(frontendDist)) {
        app.use(express.static(frontendDist));
        // Any non-API route falls through to the SPA shell
        app.get(/^(?!\/(api|uploads)).*/, (_req, res) => {
            res.sendFile(path.join(frontendDist, 'index.html'));
        });
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 6.5. Favicon handler (prevent 404 in browser console)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/favicon.ico', (_req, res) => {
    const faviconPath = path.join(__dirname, '..', 'frontend', 'public', 'favicon.ico');
    if (fs.existsSync(faviconPath)) {
        res.setHeader('Content-Type', 'image/x-icon');
        return res.sendFile(faviconPath);
    }
    return res.status(204).end();
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Unknown route → 404
// ─────────────────────────────────────────────────────────────────────────────
app.use(notFound);

// ─────────────────────────────────────────────────────────────────────────────
// 8. Global error handler  (must be last, and must have 4 parameters)
// ─────────────────────────────────────────────────────────────────────────────
app.use(errorHandler);

// ─────────────────────────────────────────────────────────────────────────────
// 9. Port Auto-selection & Server Initialization
// ─────────────────────────────────────────────────────────────────────────────

// ---- Port auto-selection (scan for first free port) ----
const isPortFree = (port) => {
    return new Promise((resolve) => {
        const srv = net.createServer();

        srv.once('error', (err) => {
            if (err && err.code === 'EADDRINUSE') return resolve(false);
            return resolve(false);
        });

        srv.once('listening', () => {
            srv.close(() => resolve(true));
        });

        srv.listen(port, '0.0.0.0');
    });
};

const killProcessOnPort = async (port) => {
    try {
        const { stdout } = await execPromise(`netstat -ano | findstr :${port} | findstr LISTENING`);
        const lines = stdout.trim().split('\n');
        const pids = new Set();

        for (const line of lines) {
            const parts = line.trim().split(/\s+/);
            const pid = parts[parts.length - 1];
            if (pid && /^\d+$/.test(pid)) {
                pids.add(pid);
            }
        }

        if (pids.size === 0) return false;

        let killedAny = false;
        for (const pid of pids) {
            if (Number(pid) === process.pid) continue;
            try {
                const { stdout: taskOutput } = await execPromise(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`);
                if (taskOutput.toLowerCase().includes('node.exe') || taskOutput.toLowerCase().includes('node')) {
                    await execPromise(`taskkill /F /PID ${pid}`);
                    console.log(`  ${c.yellow}●${c.reset} ${c.bold}[PROCESS]${c.reset}    Cleaned up stale process on port ${port} ${c.dim}(PID: ${pid})${c.reset}`);
                    killedAny = true;
                }
            } catch {
                // Process may have already exited
            }
        }
        return killedAny;
    } catch {
        return false;
    }
};

const findFreePort = async (startPort, maxAttempts = 100) => {
    let port = startPort;

    for (let i = 0; i < maxAttempts; i++) {
        // eslint-disable-next-line no-await-in-loop
        const free = await isPortFree(port);

        if (free) return port;

        console.warn(`⚠️ Port ${port} is busy, trying ${port + 1}...`);
        port += 1;
    }

    throw new Error(`No free port found starting from ${startPort} (tried ${maxAttempts} ports).`);
};

let activeConnectionsCount = 0;

function setupSocket(httpServer) {
    const io = new Server(httpServer, {
        path: '/socket.io/',
        transports: ['websocket', 'polling'],
        pingInterval: 25000,
        pingTimeout: 60000,
        allowEIO3: true,
        cors: {
            origin: (origin, callback) => {
                if (isAllowedOrigin(origin)) {
                    callback(null, true);
                } else {
                    callback(new Error('Not allowed by CORS'));
                }
            },
            credentials: true,
            methods: ['GET', 'POST'],
        },
    });

    setIo(io);
    app.set('io', io);

    io.use(async (socket, next) => {
        try {
            const authToken = socket.handshake.auth?.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
            if (!authToken) return next(new Error('Authentication required'));
            const jwt = (await import('jsonwebtoken')).default;
            const jwtConfig = (await import('./config/jwt.js')).default;
            const decoded = jwt.verify(authToken, jwtConfig.accessSecret);
            const [rows] = await pool.query(
                `SELECT u.id, u.username, u.email, u.first_name, u.last_name, u.status, u.tenant_id, r.name AS role
                 FROM users u JOIN roles r ON r.id = u.role_id
                 WHERE u.id = :id
                    OR (u.username = :username AND :username IS NOT NULL)
                    OR (u.email = :username AND :username IS NOT NULL)
                    OR (u.user_code = :id)
                 ORDER BY (u.id = :id) DESC
                 LIMIT 1`,
                { id: decoded.sub || decoded.id, username: decoded.username || null }
            );
            if (!rows.length || rows[0].status !== 'active') return next(new Error('Invalid or inactive user'));
            socket.data.user = rows[0];
            next();
        } catch (err) {
            next(new Error('Invalid token'));
        }
    });

    io.on('connection', async (socket) => {
        const user = socket.data.user;
        activeConnectionsCount++;
        const ts = new Date().toLocaleTimeString();
        console.log(`  ${c.green}●${c.reset} ${c.bold}[SOCKET]${c.reset}   ${c.green}Connected${c.reset}    ${c.bold}${user.username}${c.reset} ${c.dim}(${user.role})${c.reset} ${c.gray}• Active: ${activeConnectionsCount} • ${ts}${c.reset}`);

        // Join user's personal room
        socket.join(`user:${user.id}`);

        // Set user online status
        try {
            const chatService = await import('./services/chatService.js');
            await chatService.setOnlineStatus(user.id, true, socket.id);

            // Broadcast online status
            io.emit('user-online', { userId: user.id, username: user.username });
        } catch (err) {
            console.error('Error setting online status:', err.message);
        }

        // ===================== TICKET EVENTS =====================
        socket.on('join-ticket', async (ticketId) => {
            try {
                if (!ticketId) return;
                const [{ canAccessTicket }, ticketRepo] = await Promise.all([
                    import('./services/ticketService.js'),
                    import('./repository/ticketRepository.js'),
                ]);
                const ticket = (await ticketRepo.findById(ticketId)) || (await ticketRepo.findByIdOrRef(ticketId));
                if (!ticket) return;
                if (await canAccessTicket(user, ticket)) {
                    socket.join(`ticket:${ticketId}`);
                    if (ticket.id !== ticketId) socket.join(`ticket:${ticket.id}`);
                }
            } catch {
                // Deny silent join on error
            }
        });

        socket.on('leave-ticket', (ticketId) => {
            socket.leave(`ticket:${ticketId}`);
        });

        // ===================== CHAT ROOM EVENTS =====================
        socket.on('join-room', async (roomId) => {
            try {
                if (!roomId) return;
                const chatRepo = await import('./repository/chatRepository.js');
                const participant = await chatRepo.findParticipant(roomId, user.id);
                if (participant && participant.is_active) {
                    socket.join(`room:${roomId}`);
                }
            } catch {
                // Ignore unauthorized room join
            }
        });

        socket.on('leave-room', (roomId) => {
            socket.leave(`room:${roomId}`);
            console.log(`${user.username} left room: ${roomId}`);
        });

        // ===================== MESSAGE EVENTS =====================
        socket.on('send-message', async (data) => {
            try {
                const chatService = await import('./services/chatService.js');
                const message = await chatService.sendMessage(data, user.id);

                // Broadcast to all participants in the room
                io.to(`room:${data.roomId}`).emit('new-message', message);
            } catch (err) {
                socket.emit('error', { message: err.message });
            }
        });

        socket.on('edit-message', async (data) => {
            try {
                const chatService = await import('./services/chatService.js');
                const message = await chatService.editMessage(data.messageId, data.message, user.id);

                // Broadcast to all participants
                const chatRepo = await import('./repository/chatRepository.js');
                const originalMessage = await chatRepo.findMessageById(data.messageId);
                if (originalMessage) {
                    io.to(`room:${originalMessage.room_id}`).emit('message-edited', message);
                }
            } catch (err) {
                socket.emit('error', { message: err.message });
            }
        });

        socket.on('delete-message', async (data) => {
            try {
                const chatService = await import('./services/chatService.js');
                const messageId = typeof data === 'object' && data !== null ? data.messageId : data;
                const deleteType = typeof data === 'object' && data !== null && data.deleteType ? data.deleteType : 'everyone';
                await chatService.deleteMessage(messageId, user.id, deleteType);
            } catch (err) {
                socket.emit('error', { message: err.message });
            }
        });

        // ===================== TYPING EVENTS =====================
        socket.on('typing-start', async (roomId) => {
            try {
                const chatService = await import('./services/chatService.js');
                await chatService.setTyping(roomId, user.id, true);

                // Broadcast to others in room (not sender)
                socket.to(`room:${roomId}`).emit('user-typing', {
                    roomId,
                    userId: user.id,
                    username: user.username,
                    firstName: user.first_name,
                    lastName: user.last_name,
                });
            } catch (err) {
                console.error('Typing start error:', err.message);
            }
        });

        socket.on('typing-stop', async (roomId) => {
            try {
                const chatService = await import('./services/chatService.js');
                await chatService.setTyping(roomId, user.id, false);

                socket.to(`room:${roomId}`).emit('user-stopped-typing', {
                    roomId,
                    userId: user.id,
                });
            } catch (err) {
                console.error('Typing stop error:', err.message);
            }
        });

        // ===================== READ STATUS EVENTS =====================
        socket.on('mark-read', async (data) => {
            try {
                const chatService = await import('./services/chatService.js');
                await chatService.markMessagesAsRead(data.roomId, user.id, data.messageIds || []);

                // Broadcast read status
                io.to(`room:${data.roomId}`).emit('messages-read', {
                    roomId: data.roomId,
                    userId: user.id,
                    messageIds: data.messageIds,
                });
            } catch (err) {
                socket.emit('error', { message: err.message });
            }
        });

        // ===================== IN-APP WEBRTC VIDEO CONFERENCE =====================
        socket.on('video-join', async ({ roomId, peerInfo }) => {
            try {
                if (!roomId) return;
                const chatRepo = await import('./repository/chatRepository.js');
                const participant = await chatRepo.findParticipant(roomId, user.id);
                if (!participant || !participant.is_active) return;

                const videoRoom = `video:${roomId}`;
                socket.data.videoRoom = videoRoom;
                socket.join(videoRoom);
                socket.to(videoRoom).emit('video-user-joined', {
                    socketId: socket.id,
                    userId: user.id,
                    username: user.username,
                    firstName: user.first_name,
                    lastName: user.last_name,
                    role: user.role,
                    peerInfo: peerInfo || {}
                });
            } catch {
                // Ignore unauthorized video join
            }
        });

        socket.on('video-signal', ({ to, signal, peerInfo }) => {
            if (to) {
                io.to(to).emit('video-signal', {
                    from: socket.id,
                    signal,
                    peerInfo: peerInfo || {},
                    user: {
                        id: user.id,
                        username: user.username,
                        firstName: user.first_name,
                        lastName: user.last_name,
                        role: user.role
                    }
                });
            }
        });

        socket.on('video-stream-state', ({ roomId, isMicMuted, isCameraOff, isScreenSharing }) => {
            socket.to(`video:${roomId}`).emit('video-peer-state-changed', {
                socketId: socket.id,
                userId: user.id,
                isMicMuted,
                isCameraOff,
                isScreenSharing
            });
        });

        socket.on('video-leave', ({ roomId }) => {
            const videoRoom = `video:${roomId}`;
            socket.leave(videoRoom);
            if (socket.data.videoRoom === videoRoom) {
                socket.data.videoRoom = null;
            }
            socket.to(videoRoom).emit('video-user-left', {
                socketId: socket.id,
                userId: user.id
            });
            console.log(`Video peer left ${videoRoom}: ${user.username}`);
        });

        // ===================== DISCONNECT =====================
        socket.on('disconnect', async () => {
            if (socket.data.videoRoom) {
                socket.to(socket.data.videoRoom).emit('video-user-left', {
                    socketId: socket.id,
                    userId: user.id
                });
                socket.data.videoRoom = null;
            }
            activeConnectionsCount = Math.max(0, activeConnectionsCount - 1);
            const ts = new Date().toLocaleTimeString();
            console.log(`  ${c.gray}○${c.reset} ${c.dim}[SOCKET]   Disconnected${c.reset} ${user.username} ${c.gray}• Active: ${activeConnectionsCount} • ${ts}${c.reset}`);

            // Set user offline
            try {
                const chatService = await import('./services/chatService.js');
                await chatService.setOnlineStatus(user.id, false, null);

                // Broadcast offline status
                io.emit('user-offline', { userId: user.id, username: user.username });
            } catch (err) {
                console.error('Error setting offline status:', err.message);
            }
        });
    });

    return io;
}

const startServerOnPort = (port) => {
    return new Promise((resolve, reject) => {
        const newServer = createServer(app);

        newServer.once('listening', () => {
            console.log(`\n  ${c.green}●${c.reset} ${c.bold}DMS HELPDESK API SERVICE${c.reset} ${c.dim}v1.0.0${c.reset}\n`);
            console.log(`  ${c.green}●${c.reset} ${c.bold}Status${c.reset}       ${c.green}ONLINE${c.reset} ${c.dim}• Ready for incoming requests${c.reset}`);
            console.log(`  ${c.cyan}◆${c.reset} ${c.bold}Local API${c.reset}    ${c.cyan}http://localhost:${port}/api${c.reset}`);
            console.log(`  ${c.yellow}⚡${c.reset} ${c.bold}Realtime WS${c.reset}  ${c.yellow}Socket.IO Active & Listening${c.reset} ${c.dim}(port ${port})${c.reset}`);
            console.log(`  ${c.blue}◆${c.reset} ${c.bold}Database${c.reset}     ${c.blue}MySQL Connected${c.reset} ${c.dim}(${process.env.DB_NAME || 'helpdesk_db'})${c.reset}`);
            console.log(`  ${c.magenta}◆${c.reset} ${c.bold}Health Check${c.reset} ${c.magenta}GET /api/health${c.reset} ${c.dim}• Live connections check${c.reset}`);
            console.log(`  ${c.gray}●${c.reset} ${c.bold}Environment${c.reset}  ${c.dim}${process.env.NODE_ENV || 'development'}${c.reset}\n`);

            // Attach socket ONLY after successful start
            try {
                setupSocket(newServer);
            } catch (e) {
                console.error('❌ setupSocket failed:', e);
            }

            resolve({ server: newServer, port });
        });

        newServer.once('error', (err) => {
            reject(err);
        });

        newServer.listen(port);
    });
};

// ✅ DEFINE PORT ONLY ONCE
// Requirement: start scanning from 5005 (unless explicitly overridden)
const PORT_START = parseInt(process.env.PORT_START, 10) || parseInt(process.env.PORT, 10) || 5005;

/**
 * ✅ START: auto-scan + if race still happens, retry on next ports
 * Note: requirement says “when port 5005 is busy, auto-switch”.
 * We keep scanning from PORT_START upward and ONLY start the HTTP server once.
 */
(async () => {
    await connectDB();
    startNoticeScheduler();
    startSlaMonitor();

    const MAX_START_ATTEMPTS = 50;

    // Clean up stale node processes on the preferred port before starting
    const cleaned = await killProcessOnPort(PORT_START);
    if (cleaned) {
        console.log(`  ${c.green}●${c.reset} ${c.bold}[PROCESS]${c.reset}    Cleaned up stale process on port ${PORT_START}`);
    }

    for (let i = 0; i < MAX_START_ATTEMPTS; i++) {
        const candidatePort = PORT_START + i;

        try {
            // Optional: pre-check to reduce chance of racing with another process
            const free = await isPortFree(candidatePort);
            if (!free) {
                console.warn(`⚠️ Port ${candidatePort} is busy, trying ${candidatePort + 1}...`);
                continue;
            }

            await startServerOnPort(candidatePort);
            return;
        } catch (e) {
            if (e && e.code === 'EADDRINUSE') {
                console.warn(`⚠️ EADDRINUSE on ${candidatePort}. Retrying next port...`);
                continue;
            }
            console.error('❌ Failed to start server:', e);
            process.exit(1);
        }
    }

    console.error(`❌ Could not start server: no free ports found starting from ${PORT_START}.`);
    process.exit(1);
})();

// Scheduled task to clean up expired revoked tokens every 6 hours
setInterval(async () => {
    try {
        console.log("[SECURITY] Running cleanup for expired revoked tokens...");
        const [result] = await pool.query("DELETE FROM revoked_tokens WHERE expires_at < NOW()");
        if (result && result.affectedRows > 0) {
            console.log(`[SECURITY] Cleaned up ${result.affectedRows} expired revoked tokens.`);
        }
    } catch (err) {
        console.error("[SECURITY] Error during revoked tokens cleanup:", err);
    }
}, 6 * 60 * 60 * 1000);

export default app;   // exported so test suites can import the app directly

