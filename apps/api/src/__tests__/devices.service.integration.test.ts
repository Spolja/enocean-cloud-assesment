import { loadConfig } from '@enocean/common';
import { cleanCollections, getTestMongoClient } from '@enocean/testing';
import { Collection, Db, MongoClient } from 'mongodb';

import { DevicesService } from '../devices.service';
import { MongoService } from '../mongo.service';

/**
 * Integration tests for DevicesService aggregation.
 *
 * Requires Docker services running: yarn deps:up
 * Run with: yarn test:integration
 */

describe('DevicesService — getAggregate', () => {
  let mongoClient: MongoClient;
  let db: Db;
  let mongoService: MongoService;
  let devicesService: DevicesService;

  const DEVICE_ID = 'agg-test-device';
  const SENSOR = 'temperature';

  beforeAll(async () => {
    const config = loadConfig();
    const mongo = await getTestMongoClient(config.mongo.uri, config.mongo.dbName);
    mongoClient = mongo.client;
    db = mongo.db;

    mongoService = new MongoService(config);
    await mongoService.onModuleInit();

    devicesService = new DevicesService(mongoService);
  }, 15000);

  afterAll(async () => {
    await mongoService?.onModuleDestroy();
    await mongoClient?.close();
  });

  beforeEach(async () => {
    await cleanCollections(db);

    // 6 events split across two 5-minute buckets:
    //   Bucket 0      (ts 0–240000):  values 10, 20, 30  → min=10, max=30, avg=20, count=3
    //   Bucket 300000 (ts 300000+):   values 100, 200, 300 → min=100, max=300, avg=200, count=3
    const now = new Date();
    await mongoService.historyCol.insertMany([
      { deviceId: DEVICE_ID, sensor: SENSOR, ts: 0, value: 10, ingestedAt: now },
      { deviceId: DEVICE_ID, sensor: SENSOR, ts: 60_000, value: 20, ingestedAt: now },
      { deviceId: DEVICE_ID, sensor: SENSOR, ts: 120_000, value: 30, ingestedAt: now },
      { deviceId: DEVICE_ID, sensor: SENSOR, ts: 300_000, value: 100, ingestedAt: now },
      { deviceId: DEVICE_ID, sensor: SENSOR, ts: 360_000, value: 200, ingestedAt: now },
      { deviceId: DEVICE_ID, sensor: SENSOR, ts: 420_000, value: 300, ingestedAt: now },
    ]);
  });

  it('buckets events into correct 5m intervals', async () => {
    const result = await devicesService.getAggregate(DEVICE_ID, SENSOR, {
      from: 0,
      to: 500_000,
      intervalMs: 300_000,
    });

    expect(result).toHaveLength(2);

    expect(result[0]).toEqual({ ts: 0, min: 10, max: 30, avg: 20, count: 3 });
    expect(result[1]).toEqual({ ts: 300_000, min: 100, max: 300, avg: 200, count: 3 });
  });

  it('returns empty array when no data in range', async () => {
    const result = await devicesService.getAggregate(DEVICE_ID, SENSOR, {
      from: 1_000_000,
      to: 2_000_000,
      intervalMs: 300_000,
    });

    expect(result).toEqual([]);
  });

  it('excludes non-numeric values', async () => {
    await mongoService.historyCol.insertOne({
      deviceId: DEVICE_ID,
      sensor: SENSOR,
      ts: 50_000,
      value: 'broken' as any,
      ingestedAt: new Date(),
    });

    const result = await devicesService.getAggregate(DEVICE_ID, SENSOR, {
      from: 0,
      to: 500_000,
      intervalMs: 300_000,
    });

    // Bucket 0 still has 3 numeric events — the string is ignored
    expect(result[0].count).toBe(3);
  });

  it('respects from/to range boundaries', async () => {
    // Only include the second bucket
    const result = await devicesService.getAggregate(DEVICE_ID, SENSOR, {
      from: 300_000,
      to: 500_000,
      intervalMs: 300_000,
    });

    expect(result).toHaveLength(1);
    expect(result[0].ts).toBe(300_000);
  });
});
