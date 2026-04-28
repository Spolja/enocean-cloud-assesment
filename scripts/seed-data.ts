/**
 * Seed script — publishes realistic sensor events to Kafka.
 *
 * Usage:
 *   npx ts-node scripts/seed-data.ts
 *   npx ts-node scripts/seed-data.ts --devices 10 --hours 6 --interval 1
 *
 * Flags:
 *   --devices  N    Number of devices          (default: 5)
 *   --hours    N    How many hours of history  (default: 2)
 *   --interval N    Minutes between events     (default: 1)
 *   --topic    STR  Kafka topic                (default: device.events)
 */

import { Kafka, Producer } from 'kafkajs';

// ── CLI args ──────────────────────────────────────────────────────────────────

function arg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 ? process.argv[idx + 1] : fallback;
}

const DEVICE_COUNT = parseInt(arg('devices', '5'), 10);
const HOURS = parseInt(arg('hours', '2'), 10);
const INTERVAL_MIN = parseInt(arg('interval', '1'), 10);
const TOPIC = arg('topic', process.env.KAFKA_TOPIC || 'device.events');
const BROKERS = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',');

// ── Sensor definitions ────────────────────────────────────────────────────────

interface SensorDef {
  name: string;
  base: number;
  amplitude: number; // max drift per step
  min: number;
  max: number;
  decimals: number;
}

const SENSORS: SensorDef[] = [
  { name: 'temperature', base: 22,  amplitude: 0.3, min: 15,  max: 35,   decimals: 1 },
  { name: 'humidity',    base: 55,  amplitude: 0.5, min: 20,  max: 95,   decimals: 1 },
  { name: 'co2',         base: 600, amplitude: 10,  min: 400, max: 2000, decimals: 0 },
];

// ── Value generation (random walk) ───────────────────────────────────────────

function round(v: number, dec: number): number {
  const f = 10 ** dec;
  return Math.round(v * f) / f;
}

function randomWalk(prev: number, def: SensorDef): number {
  const delta = (Math.random() * 2 - 1) * def.amplitude;
  const next = Math.max(def.min, Math.min(def.max, prev + delta));
  return round(next, def.decimals);
}

// ── Event generation ──────────────────────────────────────────────────────────

interface SensorEvent {
  deviceId: string;
  ts: number;
  sensor: string;
  value: number;
}

function generateEvents(): SensorEvent[] {
  const events: SensorEvent[] = [];
  const stepMs = INTERVAL_MIN * 60_000;
  const endTs = Date.now();
  const startTs = endTs - HOURS * 3_600_000;
  const steps = Math.floor((endTs - startTs) / stepMs);

  for (let d = 0; d < DEVICE_COUNT; d++) {
    const deviceId = `device-${String(d + 1).padStart(3, '0')}`;

    const state: Record<string, number> = {};
    for (const def of SENSORS) {
      state[def.name] = def.base + (Math.random() * 2 - 1) * def.amplitude * 5;
    }

    for (let s = 0; s <= steps; s++) {
      const ts = startTs + s * stepMs;
      for (const def of SENSORS) {
        state[def.name] = randomWalk(state[def.name], def);
        events.push({ deviceId, ts, sensor: def.name, value: state[def.name] });
      }
    }
  }

  return events;
}

// ── Kafka publish ─────────────────────────────────────────────────────────────

async function publish(producer: Producer, events: SensorEvent[]): Promise<void> {
  const BATCH = 200;
  let sent = 0;

  for (let i = 0; i < events.length; i += BATCH) {
    const slice = events.slice(i, i + BATCH);
    await producer.send({
      topic: TOPIC,
      messages: slice.map((e) => ({
        key: e.deviceId,
        value: JSON.stringify(e),
      })),
    });
    sent += slice.length;
    process.stdout.write(`\r  Sent ${sent} / ${events.length} events...`);
  }

  process.stdout.write('\n');
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('EnOcean seed script');
  console.log(`  Devices  : ${DEVICE_COUNT}`);
  console.log(`  Sensors  : ${SENSORS.map((s) => s.name).join(', ')}`);
  console.log(`  History  : ${HOURS}h at ${INTERVAL_MIN}m intervals`);
  console.log(`  Topic    : ${TOPIC}`);
  console.log(`  Brokers  : ${BROKERS.join(', ')}`);

  const events = generateEvents();
  console.log(`\nGenerated ${events.length} events — connecting to Kafka...`);

  const kafka = new Kafka({ clientId: 'seed-script', brokers: BROKERS });
  const producer = kafka.producer();

  await producer.connect();
  console.log('Connected. Publishing...\n');

  await publish(producer, events);
  await producer.disconnect();

  const devIds = [...new Set(events.map((e) => e.deviceId))];
  const startIso = new Date(events[0].ts).toISOString();
  const endIso = new Date(events[events.length - 1].ts).toISOString();

  console.log('\nDone! Summary:');
  console.log(`  Total events : ${events.length}`);
  console.log(`  Devices      : ${devIds.join(', ')}`);
  console.log(`  Time range   : ${startIso} → ${endIso}`);
  console.log('\nWait ~1s for the worker to flush, then hit the API.');
}

main().catch((err) => {
  console.error('\nSeed failed:', err.message);
  process.exit(1);
});
