"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const api_1 = __importDefault(require("./routes/api"));
const scheduler_1 = require("./services/scheduler");
const app = (0, express_1.default)();
const PORT = process.env.PORT || 5000;
app.use((0, cors_1.default)());
app.use(express_1.default.json());
// API endpoints
app.use('/api', api_1.default);
// Serve frontend in production mode
const frontendBuildPath = path_1.default.resolve(__dirname, '../../frontend/dist');
if (fs_1.default.existsSync(frontendBuildPath)) {
    console.log(`Serving static frontend assets from: ${frontendBuildPath}`);
    app.use(express_1.default.static(frontendBuildPath));
    // Catch-all route for Single Page Application routing
    app.get('*', (req, res) => {
        res.sendFile(path_1.default.join(frontendBuildPath, 'index.html'));
    });
}
else {
    console.log('Frontend build folder not found. Serving API only. Run frontend in development mode.');
}
// Start backend Express server
app.listen(PORT, () => {
    console.log(`=========================================`);
    console.log(`SentinelMail Server running on port ${PORT}`);
    console.log(`API URL: http://localhost:${PORT}/api`);
    console.log(`=========================================`);
    // Start the continuous email parsing background service
    scheduler_1.scheduler.start();
});
// Handle graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM signal received. Shutting down gracefully...');
    scheduler_1.scheduler.stop();
    process.exit(0);
});
process.on('SIGINT', () => {
    console.log('SIGINT signal received. Shutting down gracefully...');
    scheduler_1.scheduler.stop();
    process.exit(0);
});
