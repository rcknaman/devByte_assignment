# Assumptions

1. **Experiments are Static in Memory**: For the sake of this assignment, experiment configurations are loaded statically (e.g. at startup or via hardcoded maps). In a real-world scenario, this would likely be fetched from a database or a configuration service (like LaunchDarkly or an internal service), potentially cached with a TTL.
2. **User Identifiers are Strings**: The API assumes string identifiers for users (UUIDs, usernames, session IDs), which works seamlessly with hashing.
3. **Only 100 buckets are needed**: We use modulo 100 on the integer hash output, giving 100 available buckets, which represents 1% resolution for experimental variants.
4. **No Security against prediction**: MD5 hash is not cryptographically secure and is fast. An adversary could theoretically predict which bucket they land in. Since A/B UI tests usually aren't highly sensitive, this is a sensible tradeoff for speed.
5. **JSON Payloads for Config**: A variant can provide a JSON object layout for the client to parse, allowing complex frontend UI changes without hardcoding frontend logic.
