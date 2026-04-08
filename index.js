const { start } = require('./server');
const { startWorker } = require('./src/worker');

const PORT = process.env.PORT || 8080;

(async () => {
    try {
        // Start the worker (consumer) in the same process
        // In production this would be a separate service/container
        await startWorker();

        // Start the Express server
        const app = await start();
        app.listen(PORT, () => {
            console.log(`[Server] A/B Experimentation System running on port ${PORT}`);
        });
    } catch (err) {
        console.error('[Startup] Fatal error:', err.message);
        process.exit(1);
    }
})();
