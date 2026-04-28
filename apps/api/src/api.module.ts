import { loadConfig } from '@enocean/common';
import { Module } from '@nestjs/common';

import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';
import { HealthController } from './health.controller';
import { MongoService } from './mongo.service';

const config = loadConfig();

@Module({
  controllers: [HealthController, DevicesController],
  providers: [
    { provide: 'APP_CONFIG', useValue: config },
    MongoService,
    DevicesService,
  ],
})
export class ApiModule {}
