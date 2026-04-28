import { BadRequestException } from '@nestjs/common';

import { DevicesController } from '../devices.controller';
import { DevicesService, HistoryResponse } from '../devices.service';

const makeService = (): jest.Mocked<DevicesService> =>
  ({ getHistory: jest.fn(), getAggregate: jest.fn() }) as unknown as jest.Mocked<DevicesService>;

describe('DevicesController', () => {
  let controller: DevicesController;
  let service: jest.Mocked<DevicesService>;

  beforeEach(() => {
    service = makeService();
    controller = new DevicesController(service);
  });

  describe('GET /devices/:deviceId/history', () => {
    const mockResponse: HistoryResponse = {
      data: [{ deviceId: 'dev-1', ts: 1000, sensor: 'temperature', value: 22, ingestedAt: new Date() }],
      total: 1,
      page: 1,
      limit: 50,
    };

    it('returns paginated history with defaults', async () => {
      service.getHistory.mockResolvedValue(mockResponse);

      const result = await controller.getHistory('dev-1');

      expect(result).toEqual(mockResponse);
      expect(service.getHistory).toHaveBeenCalledWith('dev-1', {
        sensor: undefined,
        from: undefined,
        to: undefined,
        page: 1,
        limit: 50,
      });
    });

    it('coerces and passes all query params', async () => {
      service.getHistory.mockResolvedValue(mockResponse);

      await controller.getHistory('dev-1', 'temperature', '1000', '2000', '2', '10');

      expect(service.getHistory).toHaveBeenCalledWith('dev-1', {
        sensor: 'temperature',
        from: 1000,
        to: 2000,
        page: 2,
        limit: 10,
      });
    });

    it('throws when page < 1', async () => {
      await expect(controller.getHistory('dev-1', undefined, undefined, undefined, '0')).rejects.toThrow(BadRequestException);
    });

    it('throws when page is not a number', async () => {
      await expect(controller.getHistory('dev-1', undefined, undefined, undefined, 'abc')).rejects.toThrow(BadRequestException);
    });

    it('throws when limit > 200', async () => {
      await expect(controller.getHistory('dev-1', undefined, undefined, undefined, undefined, '201')).rejects.toThrow(BadRequestException);
    });

    it('throws when limit < 1', async () => {
      await expect(controller.getHistory('dev-1', undefined, undefined, undefined, undefined, '0')).rejects.toThrow(BadRequestException);
    });

    it('throws when from > to', async () => {
      await expect(controller.getHistory('dev-1', undefined, '2000', '1000')).rejects.toThrow(BadRequestException);
    });

    it('throws when from is not a valid timestamp', async () => {
      await expect(controller.getHistory('dev-1', undefined, 'bad')).rejects.toThrow(BadRequestException);
    });
  });

  describe('GET /devices/:deviceId/sensors/:sensor/aggregate', () => {
    it('validates and calls getAggregate', async () => {
      service.getAggregate.mockResolvedValue([]);

      await controller.getAggregate('dev-1', 'temperature', '1000', '2000', '5m');

      expect(service.getAggregate).toHaveBeenCalledWith('dev-1', 'temperature', {
        from: 1000,
        to: 2000,
        intervalMs: 300_000,
      });
    });

    it('throws when interval is missing', async () => {
      await expect(controller.getAggregate('dev-1', 'temperature', '1000', '2000')).rejects.toThrow(BadRequestException);
    });

    it('throws when interval is invalid', async () => {
      await expect(controller.getAggregate('dev-1', 'temperature', '1000', '2000', '30m')).rejects.toThrow(BadRequestException);
    });

    it('throws when from is missing', async () => {
      await expect(controller.getAggregate('dev-1', 'temperature', undefined, '2000', '5m')).rejects.toThrow(BadRequestException);
    });

    it('throws when from > to', async () => {
      await expect(controller.getAggregate('dev-1', 'temperature', '2000', '1000', '5m')).rejects.toThrow(BadRequestException);
    });
  });
});
