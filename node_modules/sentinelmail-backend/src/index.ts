import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import apiRouter from './routes/api';
import { scheduler } from './services/scheduler';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// API endpoints
app.use('/api', apiRouter);

// Serve frontend in production mode
const frontendBuildPath = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendBuildPath)) {
  console.log(`Serving static frontend assets from: ${frontendBuildPath}`);
  app.use(express.static(frontendBuildPath));
  
  // Catch-all route for Single Page Application routing
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendBuildPath, 'index.html'));
  });
} else {
  console.log('Frontend build folder not found. Serving API only. Run frontend in development mode.');
}

// Start backend Express server
app.listen(PORT, () => {
  console.log(`=========================================`);
  console.log(`SentinelMail Server running on port ${PORT}`);
  console.log(`API URL: http://localhost:${PORT}/api`);
  console.log(`=========================================`);
  
  // Start the continuous email parsing background service
  scheduler.start();
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM signal received. Shutting down gracefully...');
  scheduler.stop();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT signal received. Shutting down gracefully...');
  scheduler.stop();
  process.exit(0);
});
