/**
 * worker.js — RabbitMQ consumer
 *
 * Runs as a separate long-lived process (or alongside the server).
 * Drains the 'assignment.persist' queue and writes each assignment to MySQL.
 * 
 * Crash resilience:
 * - Messages are acked only AFTER successful DB write.
 * - If the worker crashes mid-processing, RabbitMQ re-queues the unacked message.
 * - INSERT IGNORE in saveAssignment makes double-processing safe (idempotent).
 */

const amqp = require('amqplib');
const { saveAssignment, saveEvent } = require('./db');

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const QUEUE_NAME = 'assignment.persist';

async function startWorker(retries = 10, delay = 3000) {
    let conn, channel;

    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            conn = await amqp.connect(RABBITMQ_URL);
            channel = await conn.createChannel();
            await channel.assertQueue(QUEUE_NAME, { durable: true });

            // Process one message at a time to avoid DB overload
            channel.prefetch(1);

            console.log('[Worker] Waiting for messages...');

            channel.consume(QUEUE_NAME, async (msg) => {
                if (!msg) return;

                let payload;
                try {
                    payload = JSON.parse(msg.content.toString());
                    const { type, userId, experimentId } = payload;

                    if (type === 'assignment') {
                        const { variantName, config } = payload;
                        await saveAssignment(userId, experimentId, variantName, config);
                        console.log(`[Worker] Saved assignment: user=${userId} exp=${experimentId}`);
                    } else if (type === 'event') {
                        const { eventType } = payload;
                        await saveEvent(userId, experimentId, eventType);
                        console.log(`[Worker] Saved event: user=${userId} exp=${experimentId} type=${eventType}`);
                    } else {
                        // Compatibility for old messages without 'type' (pre-update)
                        const { variantName, config } = payload;
                        await saveAssignment(userId, experimentId, variantName, config);
                    }

                    // Acknowledge: tell RabbitMQ this message was processed successfully
                    channel.ack(msg);
                } catch (err) {
                    console.error('[Worker] Failed to process message:', err.message, payload);
                    // Negative-ack: requeue the message so it isn't lost
                    channel.nack(msg, false, true);
                }
            });

            return; // connected — exit the retry loop
        } catch (err) {
            console.warn(`[Worker] Attempt ${attempt}/${retries} failed: ${err.message}. Retrying in ${delay}ms...`);
            if (attempt === retries) throw new Error('[Worker] Could not connect to RabbitMQ');
            await new Promise(r => setTimeout(r, delay));
        }
    }
}

module.exports = { startWorker };
