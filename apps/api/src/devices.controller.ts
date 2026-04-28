import { BadRequestException, Controller, Get, Param, Query } from '@nestjs/common';

import { DevicesService } from './devices.service';

const INTERVALS: Record<string, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '1h': 3_600_000,
  '1d': 86_400_000,
};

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
    const page = pageStr !== undefined ? parseInt(pageStr, 10) : 1;
    const limit = limitStr !== undefined ? parseInt(limitStr, 10) : 50;

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException('page must be a positive integer');
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      throw new BadRequestException('limit must be between 1 and 200');
    }

    let from: number | undefined;
    let to: number | undefined;

    if (fromStr !== undefined) {
      from = parseInt(fromStr, 10);
      if (!Number.isFinite(from)) throw new BadRequestException('from must be a valid timestamp');
    }
    if (toStr !== undefined) {
      to = parseInt(toStr, 10);
      if (!Number.isFinite(to)) throw new BadRequestException('to must be a valid timestamp');
    }
    if (from !== undefined && to !== undefined && from > to) {
      throw new BadRequestException('from must be less than or equal to to');
    }

    return this.devicesService.getHistory(deviceId, { sensor, from, to, page, limit });
  }

  @Get(':deviceId/sensors/:sensor/aggregate')
  async getAggregate(
    @Param('deviceId') deviceId: string,
    @Param('sensor') sensor: string,
    @Query('from') fromStr?: string,
    @Query('to') toStr?: string,
    @Query('interval') interval?: string,
  ) {
    if (!fromStr || !toStr || !interval) {
      throw new BadRequestException('from, to, and interval are required');
    }

    const intervalMs = INTERVALS[interval];
    if (!intervalMs) {
      throw new BadRequestException('interval must be one of: 1m, 5m, 1h, 1d');
    }

    const from = parseInt(fromStr, 10);
    const to = parseInt(toStr, 10);

    if (!Number.isFinite(from)) throw new BadRequestException('from must be a valid timestamp');
    if (!Number.isFinite(to)) throw new BadRequestException('to must be a valid timestamp');
    if (from > to) throw new BadRequestException('from must be less than or equal to to');

    return this.devicesService.getAggregate(deviceId, sensor, { from, to, intervalMs });
  }
}
