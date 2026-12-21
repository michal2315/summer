import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { SummariesService } from './summaries.service';

const EVERY_MS = 60 * 60 * 1000;

/** Hourly (and at startup): summaries in the trash for TRASH_DAYS are deleted for good, with their files. */
@Injectable()
export class TrashPurger implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(TrashPurger.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly summaries: SummariesService) {}

  onApplicationBootstrap(): void {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    try {
      const n = await this.summaries.purgeTrash();
      if (n) this.logger.log(`deleted ${n} summaries from the trash for good`);
    } catch (e) {
      this.logger.error(`trash purge failed: ${(e as Error).message}`);
    }
  }
}
