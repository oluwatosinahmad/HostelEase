import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import db from './db';
import { runMigrations } from './migrate';
import { runSeed } from './seed';
import authRoutes from './routes/authRoutes';
import propertyRoutes from './routes/propertyRoutes';
import savedRoutes from './routes/savedRoutes';
import inspectionRoutes from './routes/inspectionRoutes';
import reportRoutes from './routes/reportRoutes';
import providerRoutes from './routes/providerRoutes';
import adminRoutes from './routes/adminRoutes';
import areaRoutes from './routes/areaRoutes';
import uploadRoutes from './routes/uploadRoutes';
import notificationRoutes from './routes/notificationRoutes';
import verificationRoutes from './routes/verificationRoutes';
import publicProviderRoutes from './routes/publicProviderRoutes';
import discoveryRoutes from './routes/discoveryRoutes';
import messageRoutes from './routes/messageRoutes';
import presenceRoutes from './routes/presenceRoutes';
import bookingRoutes from './routes/bookingRoutes';
import paymentRoutes from './routes/paymentRoutes';
import studentDashboardRoutes from './routes/studentDashboardRoutes';
import aiAssistantRoutes from './routes/aiAssistantRoutes';
import disputeRoutes from './routes/disputeRoutes';
import moveInRoutes from './routes/moveInRoutes';
import intelligenceRoutes from './routes/intelligenceRoutes';
import communityRoutes from './routes/communityRoutes';
import roommateRoutes from './routes/roommateRoutes';
import operationsRoutes from './routes/operationsRoutes';
import adminRevenueRoutes from './routes/adminRevenueRoutes';
import videoRoutes from './routes/videoRoutes';
import realtimeRoutes from './routes/realtimeRoutes';
import safeWalkRoutes from './routes/safeWalkRoutes';
import utilityRoutes from './routes/utilityRoutes';
import maintenanceRoutes from './routes/maintenanceRoutes';
import splitRentRoutes from './routes/splitRentRoutes';

import { securityHeaders } from './middleware/securityHeaders';
import { sanitizeInputs } from './middleware/sanitize';
import { authRateLimiter, paymentRateLimiter, bookingRateLimiter, generalApiRateLimiter } from './middleware/rateLimiter';
import monitoringRoutes from './routes/monitoringRoutes';
import { syncService } from './services/syncService';
import { reconcileMissingProfiles } from './services/userProfileService';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure migrations run automatically on startup
runMigrations();

// Non-destructively reconcile any users missing student_profiles or provider_profiles rows
const reconciled = reconcileMissingProfiles();
if (reconciled.studentsRepaired > 0 || reconciled.providersRepaired > 0) {
  console.log(`🧩 Reconciled missing user profiles: ${reconciled.studentsRepaired} students, ${reconciled.providersRepaired} agents.`);
}

// Auto-seed initial catalog if database is fresh/empty AND not deliberately cleared
try {
  const seedLock = db.prepare("SELECT value FROM system_settings WHERE key = 'auto_seed_disabled'").get() as { value: string } | undefined;
  if (seedLock?.value === 'true') {
    console.log('🔒 Auto-seed is disabled (test data clearance executed or manual lock set). Preserving cleared state on startup.');
  } else {
    const propCount = db.prepare('SELECT count(*) as count FROM properties').get() as { count: number };
    if (!propCount || propCount.count === 0) {
      console.log('🌱 Fresh database detected on startup. Auto-seeding initial LAUTECH catalog...');
      runSeed();
    }
  }
} catch (e) {
  console.warn('Auto-seed check warning:', e);
}

const app = express();
const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'production';
const SERVER_START_TIME = new Date();

// 1. Production Security Headers
app.use(securityHeaders);

// 2. CORS Configuration
const allowedOrigins = process.env.CORS_ORIGIN 
  ? process.env.CORS_ORIGIN.split(',').map(o => o.trim())
  : '*';

app.use(cors({
  origin: allowedOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type', 
    'Authorization', 
    'X-Requested-With', 
    'x-user-email', 
    'x-user-id', 
    'x-user-role', 
    'X-User-Email', 
    'X-User-Id', 
    'X-User-Role'
  ]
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 3. XSS & Input Sanitization
app.use(sanitizeInputs);

// 4. Rate Limiting Middleware
app.use('/api', generalApiRateLimiter);
app.use('/api/auth/login', authRateLimiter);
app.use('/api/auth/register', authRateLimiter);
app.use('/api/payments/initiate', paymentRateLimiter);
app.use('/api/bookings/create', bookingRateLimiter);

// Ensure upload directory exists and serve uploaded accommodation media with HTTP 206 video streaming
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Dedicated Byte-Range Video Streaming Handler for iPhone Safari, Android & Desktop
app.get('/uploads/:filename', (req: Request, res: Response, next: NextFunction) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(UPLOAD_DIR, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Media file not found' });
  }

  const ext = path.extname(filename).toLowerCase();
  const videoMimeTypes: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.ogg': 'video/ogg',
    '.mkv': 'video/x-matroska'
  };

  const isVideo = Boolean(videoMimeTypes[ext]);
  const mimeType = videoMimeTypes[ext] || (ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (!isVideo) {
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=604800');
    return res.sendFile(filePath);
  }

  try {
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      // Parse Range header (e.g. "bytes=0-1048575")
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

      if (start >= fileSize || end >= fileSize) {
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        return res.status(416).send('Requested Range Not Satisfiable');
      }

      const chunkSize = end - start + 1;
      const fileStream = fs.createReadStream(filePath, { start, end });

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mimeType,
        'Cache-Control': 'no-cache'
      });

      fileStream.pipe(res);
    } else {
      // Full stream if no range requested
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': mimeType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (err: any) {
    console.error('Error streaming video:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to stream media file' });
    }
  }
});

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

// Health check and system monitoring
app.use('/api/monitoring', monitoringRoutes);
app.get('/api/health', (req: Request, res: Response) => {
  let dbStatus = 'healthy';
  try {
    db.prepare('SELECT 1').get();
  } catch (err: any) {
    dbStatus = `unhealthy: ${err.message}`;
  }

  const uptimeSeconds = Math.floor((Date.now() - SERVER_START_TIME.getTime()) / 1000);

  res.status(dbStatus === 'healthy' ? 200 : 503).json({
    status: dbStatus === 'healthy' ? 'ok' : 'degraded',
    platform: 'Hostel Ease',
    tagline: 'Find your hostel. Stress less.',
    university: 'LAUTECH, Ogbomoso, Oyo State, Nigeria',
    environment: NODE_ENV,
    database: dbStatus,
    uptimeSeconds,
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/saved', savedRoutes);
app.use('/api/saved-properties', savedRoutes);
app.use('/api/inspections', inspectionRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/provider', providerRoutes);
app.use('/api/provider/videos', videoRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin/operations', operationsRoutes);
app.use('/api/admin/revenue', adminRevenueRoutes);
app.use('/api/areas', areaRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/verification', verificationRoutes);
app.use('/api/public/providers', publicProviderRoutes);
app.use('/api/discovery', discoveryRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/presence', presenceRoutes);
app.use('/api/realtime', realtimeRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/student', studentDashboardRoutes);
app.use('/api/ai', aiAssistantRoutes);
app.use('/api/disputes', disputeRoutes);
app.use('/api/move-in', moveInRoutes);
app.use('/api/intelligence', intelligenceRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/roommates', roommateRoutes);
app.use('/api/safewalk', safeWalkRoutes);
app.use('/api/utilities', utilityRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/split-rent', splitRentRoutes);
app.get('/api/sync/status', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    environment: NODE_ENV,
    ...syncService.getStatus()
  });
});

// Production Static Serving: Unified React SPA delivery
const DIST_PATH = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_PATH)) {
  app.use(express.static(DIST_PATH, {
    maxAge: '1d',
    index: false
  }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(DIST_PATH, 'index.html'));
  });
}

// Global Production-Safe Error Handler (Masks database traces and leaks)
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  const errorId = `ERR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  console.error(`[SERVER ERROR ${errorId}]`, err);

  const isProd = NODE_ENV === 'production';
  const statusCode = err.status || 500;
  
  // Safe client response without internal implementation or SQL leak
  const clientMessage = isProd && statusCode === 500
    ? 'An unexpected error occurred while processing your request. Please try again or contact Hostel Ease support.'
    : (err.message || 'Internal Server Error');

  res.status(statusCode).json({
    error: clientMessage,
    code: err.code || 'SERVER_ERROR',
    errorId,
    timestamp: new Date().toISOString()
  });
});

// Start Server
const server = app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`🚀 Hostel Ease Production Server running on 0.0.0.0:${PORT} [${NODE_ENV}]`);
  console.log(`📍 Market: LAUTECH students | Ogbomoso, Oyo State, Nigeria`);
  console.log(`🌐 Health check: http://localhost:${PORT}/api/health`);
  // Start background bidirectional synchronization with live site
  syncService.start().catch((err: any) => console.warn('SyncService startup warning:', err.message));
});

// Graceful Shutdown for Process Managers (PM2, Docker, systemd)
function handleGracefulShutdown(signal: string) {
  console.log(`\n🛑 Received ${signal}. Starting graceful shutdown...`);
  syncService.stop();
  server.close(() => {
    console.log('🔒 HTTP server closed.');
    try {
      db.close();
      console.log('💾 SQLite database connection closed cleanly.');
    } catch (e: any) {
      console.error('Error closing SQLite database:', e.message);
    }
    process.exit(0);
  });

  // Force exit if hanging after 10 seconds
  setTimeout(() => {
    console.error('⚠️ Forcefully terminating process after timeout.');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
process.on('SIGINT', () => handleGracefulShutdown('SIGINT'));

export default app;
