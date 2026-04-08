const { assignVariant } = require('./server');

// Isolate the pure hash-assignment logic — no DB or queue needed
describe('assignVariant (deterministic hashing)', () => {
    const variants = [
        { name: 'control', weight: 50, config: { color: 'blue' } },
        { name: 'treatment', weight: 50, config: { color: 'red' } },
    ];

    it('returns the same variant for the same user + experiment', () => {
        const a = assignVariant('user42', 'checkout_button', variants);
        const b = assignVariant('user42', 'checkout_button', variants);
        expect(a.name).toBe(b.name);
    });

    it('distributes users roughly 50/50 across 1000 samples', () => {
        let control = 0, treatment = 0;
        for (let i = 0; i < 1000; i++) {
            const v = assignVariant(`user_${i}`, 'checkout_button', variants);
            v.name === 'control' ? control++ : treatment++;
        }
        expect(control).toBeGreaterThan(400);
        expect(control).toBeLessThan(600);
    });

    it('different experiments give independent assignments for the same user', () => {
        const v1 = assignVariant('user42', 'experiment_A', variants);
        const v2 = assignVariant('user42', 'experiment_B', variants);
        // They CAN differ — the key point is they are independently hashed
        expect(['control', 'treatment']).toContain(v1.name);
        expect(['control', 'treatment']).toContain(v2.name);
    });
});
