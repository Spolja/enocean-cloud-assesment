import { BadRequestException, Controller, Get, Param, Query } from '@nestjs/common';
import { ZodError } from 'zod';

import { DevicesService } from './devices.service';
import { getAggregateSchema, GetAggregateType, INTERVAL_MS } from './types/get-aggregate.type';
import { getHistorySchema, GetHistoryType } from './types/get-history.type';

function parseOrThrow<T>(schema: { parse: (v: unknown) => T }, data: unknown): T {
  try {
    return schema.parse(data);
  } catch (err) {
    if (err instanceof ZodError) {
      throw new BadRequestException(err.issues.map((i) => i.message).join('; '));
    }
    throw err;
  }
}

@Controller('devices')
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get(':deviceId/history')
  async getHistory(
    @Param('deviceId') deviceId: string,
    @Query('sensor') sensor?: string,
    @Query('from') fromStr?: string,
    @Query('to') toStr?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
  ) {
    const params: GetHistoryType = parseOrThrow(getHistorySchema, {
      sensor,
      from: fromStr,
      to: toStr,
      page: pageStr,
      limit: limitStr,
    });

    return this.devicesService.getHistory(deviceId, params);
  }

  @Get(':deviceId/sensors/:sensor/aggregate')
  async getAggregate(
    @Param('deviceId') deviceId: string,
    @Param('sensor') sensor: string,
    @Query('from') fromStr?: string,
    @Query('to') toStr?: string,
    @Query('interval') interval?: string,
  ) {
    const params: GetAggregateType = parseOrThrow(getAggregateSchema, {
      from: fromStr,
      to: toStr,
      interval,
    });

    return this.devicesService.getAggregate(deviceId, sensor, {
      from: params.from,
      to: params.to,
      intervalMs: INTERVAL_MS[params.interval],
    });
  }
}
