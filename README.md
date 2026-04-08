# A/B Experimentation System

## Architecture Choice
This system relies on **Deterministic Hashing** for variant assignment instead of maintaining state in a database.
By concatenating `ExperimentID` and `UserID`, and passing it through an MD5 hash, we map the resulting hash into a namespace of 0-99.
This value is compared against the cumulative weights of the experiment variants to determine the assigned variant.

**Why Deterministic Hashing?**
- **State-free Allocation**: Assignments persist across container restarts, because the hash function evaluates deterministically every time. We don't need a persistent data store just to remember who got what.
- **Performance**: Hashing is O(1) and extremely fast. We can run this without database lookups on the critical path.
- **Consistency**: The same user always gets the same variant for the same experiment.

## Tech Stack
Node.js + Express.js

## How to Build
```sh
docker build -t ab-experiment-sys .
```

## How to Run
```sh
docker run -p 8080:8080 ab-experiment-sys
```

## How to Trigger the Core Functionality
You can trigger the assignment using `curl`. 

**Endpoint**: `GET /assign?user_id=<user_id>&experiment_id=<experiment_id>`

**Example**:
```sh
# Request assignment for user 'user-123' in experiment 'checkout_button'
curl -s "http://localhost:8080/assign?user_id=alice&experiment_id=checkout_button"
```

## Test Command
Tests are built using Jest. You can run the test suite locally using:
```sh
npm test
```
The tests validate the deterministic hashing assignments, relative distribution of buckets, and the API error handling.

The response will be a JSON object detailing the assigned variant and optional payload configurations.

## API Documentation
### GET `/assign`
**Parameters**:
- `user_id` (string, required): A unique identifier for the user.
- `experiment_id` (string, required): The ID of the experiment to be assigned.

**Response**:
```json
{
  "user_id": "alice",
  "experiment_id": "checkout_button",
  "variant": "treatment",
  "config": {
    "color": "red",
    "text": "Buy Now"
  }
}
```

## Observability & Debuggability
- **Request Logging**: We use `morgan` to log all API requests in the combined format. This helps track API hit ratios.
- **Error Handling**: Basic parameterized errors and contextual failures (400, 404, 500) are returned directly to the client as well as logged internally.
- Simple stateless application logic makes debugging much easier compared to stateful variants.


## Trade-offs and Alternatives considered
- **Database Assignment**: We could have persisted allocations in Postgres/Redis. This allows manual overrides and true guarantees even if hash parameters change, but introduces heavy operational overhead, higher latency, and state dependency.
