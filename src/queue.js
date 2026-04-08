const amqp = require('amqplib');

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const QUEUE_NAME = 'assignment.persist';

let channel = null;
let connection = null;

/**
 * Connect to RabbitMQ and create a durable channel.
 * Called once at startup. Retries with backoff if RabbitMQ isn't ready yet.
 */
async function connectQueue(retries = 10, delay = 3000) {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            connection = await amqp.connect(RABBITMQ_URL);
            channel = await connection.createChannel();

            // assertQueue makes the queue durable: messages survive RabbitMQ restarts
            await channel.assertQueue(QUEUE_NAME, { durable: true });

            console.log('[Queue] Connected to RabbitMQ');
            return;
        } catch (err) {
            console.warn(`[Queue] Attempt ${attempt}/${retries} failed: ${err.message}. Retrying in ${delay}ms...`);
            if (attempt === retries) throw new Error('[Queue] Could not connect to RabbitMQ after retries');
            await new Promise(r => setTimeout(r, delay));
        }
    }
}

/**
 * Push an assignment-persist job onto the RabbitMQ queue.
 * Non-blocking — HTTP response is already sent by the time this is called.
 * persistent:true means the message survives a RabbitMQ broker restart.
 */
function enqueueAssignment(userId, experimentId, variantName, config) {
    if (!channel) {
        console.error('[Queue] Channel not ready, skipping enqueue');
        return;
    }
    const payload = JSON.stringify({ type: 'assignment', userId, experimentId, variantName, config });
    channel.sendToQueue(QUEUE_NAME, Buffer.from(payload), { persistent: true });
}

/**
 * Push a conversion event onto the RabbitMQ queue.
 */
function enqueueEvent(userId, experimentId, eventType) {
    if (!channel) {
        console.error('[Queue] Channel not ready, skipping enqueue');
        return;
    }
    const payload = JSON.stringify({ type: 'event', userId, experimentId, eventType });
    channel.sendToQueue(QUEUE_NAME, Buffer.from(payload), { persistent: true });
}

module.exports = { connectQueue, enqueueAssignment, enqueueEvent, QUEUE_NAME };
