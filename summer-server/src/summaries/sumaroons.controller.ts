import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Me } from '../auth/auth.guard';
import { CurrentUser } from '../auth/identity-provider';
import { ApiSumaroon } from '../common/api-types';
import { IdPipe } from '../common/validation';
import { SumaroonsService } from './sumaroons.service';

/**
 * A running summary's sumaroons. Registered before SummariesController (summaries.module.ts), whose
 * `GET summary/:id/:isMine` would otherwise take `GET summary/:id/sumaroons`.
 */
@Controller('summary/:id/sumaroons')
export class SumaroonsController {
  constructor(private readonly sumaroons: SumaroonsService) {}

  /** ?text= (words in the content or link) &order=asc|desc (by date) */
  @Get()
  list(@Me() me: CurrentUser, @Param('id', IdPipe) id: string, @Query() query: unknown): Promise<ApiSumaroon[]> {
    return this.sumaroons.list(me, id, query);
  }

  @Post()
  create(@Me() me: CurrentUser, @Param('id', IdPipe) id: string, @Body() body: unknown): Promise<ApiSumaroon> {
    return this.sumaroons.create(me, id, body);
  }

  @Put(':sumaroonId')
  update(@Me() me: CurrentUser, @Param('id', IdPipe) id: string, @Param('sumaroonId', IdPipe) sumaroonId: string, @Body() body: unknown): Promise<ApiSumaroon> {
    return this.sumaroons.update(me, id, sumaroonId, body);
  }

  @Delete(':sumaroonId')
  async remove(@Me() me: CurrentUser, @Param('id', IdPipe) id: string, @Param('sumaroonId', IdPipe) sumaroonId: string): Promise<object> {
    await this.sumaroons.delete(me, id, sumaroonId);
    return {};
  }
}
