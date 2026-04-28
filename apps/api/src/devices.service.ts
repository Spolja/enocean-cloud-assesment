import { DeviceHistoryDoc } from '@enocean/common';
import { Injectable } from '@nestjs/common';

import { MongoService } from './mongo.service';

export interface HistoryQuery {
  sensor?: string;
  from?: number;
  to?: number;
  page: number;
  limit: number;
}

export interface HistoryResponse {
  data: DeviceHistoryDoc[];
  total: number;
  page: number;
  limit: number;
}

export interface AggregateQuery {
  from: number;
  to: number;
  intervalMs: number;
}

export interface AggregatePoint {
  ts: number;
  min: number;
  max: number;
  avg: number;
  count: number;
}

@Injectable()
export class DevicesService {
  constructor(private readonly mongo: MongoService) {}

  async getHistory(deviceId: string, query: HistoryQuery): Promise<HistoryResponse> {
    const { sensor, from, to, page, limit } = query;

    const filter: Record<string, any> = { deviceId };
    if (sensor) filter.sensor = sensor;
    if (from !== undefined || to !== undefined) {
      filter.ts = {};
      if (from !== undefined) filter.ts.$gte = from;
      if (to !== undefined) filter.ts.$lte = to;
    }

    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.mongo.historyCol.find(filter).sort({ ts: -1 }).skip(skip).limit(limit).toArray(),
      this.mongo.historyCol.countDocuments(filter),
    ]);

    return { data, total, page, limit };
  }

  async getAggregate(
    deviceId: string,
    sensor: string,
    query: AggregateQuery,
  ): Promise<AggregatePoint[]> {
    const { from, to, intervalMs } = query;

    return this.mongo.historyCol
      .aggregate<AggregatePoint>([
        {
          $match: {
            deviceId,
            sensor,
            ts: { $gte: from, $lte: to },
            value: { $type: 'number' },
          },
        },
        {
          $group: {
            _id: {
              $multiply: [{ $floor: { $divide: ['$ts', intervalMs] } }, intervalMs],
            },
            min: { $min: '$value' },
            max: { $max: '$value' },
            avg: { $avg: '$value' },
            count: { $sum: 1 },
          },
        },
        { $project: { _id: 0, ts: '$_id', min: 1, max: 1, avg: 1, count: 1 } },
        { $sort: { ts: 1 } },
      ])
      .toArray();
  }
}
