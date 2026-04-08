# A/B Experimentation System

## Architecture: Hybrid Deterministic Hashing
This system uses **Deterministic Hashing** for instant, stateless variant assignment, combined with an **Asynchronous Write-through** layer for long-term analytics and durability.

### Key Features:
- **Stateless Hot Path**: Assignments are calculated in microseconds using MD5(UserID:ExpID). No DB lookup is required to serve a variant.
- **Consistent UX**: A user always sees the same variant across sessions and restarts.
- **Durable Analytics**: Every assignment and conversion is queued via **RabbitMQ** and persisted to **MySQL** in the background.
- **High Availability**: The app starts and serves traffic even if the DB or Queue is temporarily down (using built-in seed experiments).

---

## Tech Stack
- **Runtime**: Node.js + Express
- **Message Broker**: RabbitMQ (Durable queues)
- **Database**: MySQL 8.0 (Persistent storage)
- **Containerization**: Docker Compose

---

## Getting Started

### 1. Build and Run
The easiest way to start the entire stack (App, DB, Queue) is using Docker Compose:
```sh
docker compose up --build -d
```

### 2. Verify Health
```sh
curl http://localhost:8080/health
```

---

## API Documentation

### 1. Get Assignments
Get the assigned variants for all active experiments for a specific user.
- **Endpoint**: `GET /experiment?user_id=<id>`
- **Sample**: `curl "http://localhost:8080/experiment?user_id=42"`

### 2. Track Conversion
Log an event (click, purchase, etc.) for a user. These are processed asynchronously.
- **Endpoint**: `POST /track`
- **Body**: `{ "user_id": "42", "experiment_id": "checkout_button", "event_type": "click" }`
- **Sample**: 
  ```sh
  curl -X POST -H "Content-Type: application/json" \
    -d '{"user_id": "42", "experiment_id": "checkout_button", "event_type": "click"}' \
    "http://localhost:8080/track"
  ```

### 3. View Results (The Winner)
Get real-time conversion rates and statistics to determine which variant is winning.
- **Endpoint**: `GET /results?experiment_id=<id>`
- **Sample**: `curl "http://localhost:8080/results?experiment_id=checkout_button"`

---

## How it Works
1. **Assignment**: When `/experiment` is called, the server uses the `userId` to pick a "bucket" from 0-99. 
2. **Persistence**: A message is sent to RabbitMQ to record that this user saw this variant.
3. **Conversion**: When the user clicks a button, `/track` enqueues a "conversion" message.
4. **Worker**: A background worker pulls these messages and saves them to the `assignments` and `events` tables in MySQL.
5. **Analysis**: The `/results` API joins these tables to calculate exactly how well each variant is performing.
