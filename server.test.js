const request = require('supertest');
const { app, assignVariant, EXPERIMENTS } = require('./server');

describe('A/B Experimentation System', () => {

    describe('assignVariant', () => {
        it('should deterministically assign the same variant to the same user', () => {
            const variants = EXPERIMENTS['checkout_button'].variants;
            const assignment1 = assignVariant('alice123', 'checkout_button', variants);
            const assignment2 = assignVariant('alice123', 'checkout_button', variants);

            expect(assignment1.name).toEqual(assignment2.name);
        });

        it('should relatively distribute effectively according to weights', () => {
            // With enough samples, we should see both control and treatment roughly 50-50
            const variants = EXPERIMENTS['checkout_button'].variants;
            let controlCount = 0;
            let treatmentCount = 0;

            for (let i = 0; i < 1000; i++) {
                const assignment = assignVariant(`user_${i}`, 'checkout_button', variants);
                if (assignment.name === 'control') controlCount++;
                else treatmentCount++;
            }

            // Expected around 500 each, check if within a reasonable margin (10% = 400 to 600)
            expect(controlCount).toBeGreaterThan(400);
            expect(controlCount).toBeLessThan(600);
            expect(treatmentCount).toBeGreaterThan(400);
            expect(treatmentCount).toBeLessThan(600);
        });
    });

    describe('GET /assign API', () => {
        it('should return 400 if user_id or experiment_id is missing', async () => {
            const res = await request(app).get('/assign?user_id=alice');
            expect(res.statusCode).toEqual(400);
            expect(res.body.error).toBeDefined();
        });

        it('should return 404 if experiment does not exist', async () => {
            const res = await request(app).get('/assign?user_id=alice&experiment_id=invalid_experiment');
            expect(res.statusCode).toEqual(404);
            expect(res.body.error).toBeDefined();
        });

        it('should return 200 and assignment for a valid request', async () => {
            const res = await request(app).get('/assign?user_id=alice&experiment_id=checkout_button');
            expect(res.statusCode).toEqual(200);
            expect(res.body.user_id).toEqual('alice');
            expect(res.body.experiment_id).toEqual('checkout_button');
            expect(res.body.variant).toBeDefined();
            expect(res.body.config).toBeDefined();
        });
    });
});
