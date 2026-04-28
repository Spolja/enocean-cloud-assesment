import { AppConfig, DeviceHistoryDoc, Logger } from '@enocean/common';
import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Collection, MongoClient } from 'mongodb';

const logger = new Logger('mongo-service');

@Injectable()
export class MongoService implements OnModuleInit, OnModuleDestroy {
  private client!: MongoClient;
  historyCol!: Collection<DeviceHistoryDoc>;

  constructor(@Inject('APP_CONFIG') private readonly config: AppConfig) {}

  async onModuleInit() {
    this.client = new MongoClient(this.config.mongo.uri);
    await this.client.connect();
    const db = this.client.db(this.config.mongo.dbName);
    this.historyCol = db.collection('devices.history');
    logger.info('MongoDB connected');
  }

  async onModuleDestroy() {
    await this.client?.close();
    logger.info('MongoDB connection closed');
  }
}
