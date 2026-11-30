import { BadRequestException, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeadLetterDto, toDeadLetter } from './dto/dead-letter.dto';
import { InboxService } from './inbox.service';

@ApiTags('inbox')
@Controller('inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get('dead-letters')
  @ApiOperation({ summary: 'List events that exhausted retries' })
  @ApiOkResponse({ type: DeadLetterDto, isArray: true })
  async list(@Query('limit') limit?: string): Promise<DeadLetterDto[]> {
    const rows = await this.inbox.listDeadLetters(parseLimit(limit));
    return rows.map(toDeadLetter);
  }

  @Post('dead-letters/:stripeEventId/replay')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Put a dead-lettered event back on the queue. Does not call Stripe.',
  })
  async replay(
    @Param('stripeEventId') stripeEventId: string,
  ): Promise<{ replayed: true; stripeEventId: string; status: string }> {
    const event = await this.inbox.replay(stripeEventId);
    return { replayed: true, stripeEventId: event.stripeEventId, status: event.status };
  }
}

function parseLimit(value: string | undefined): number {
  if (value === undefined || value === '') {
    return 50;
  }
  if (!/^\d+$/.test(value)) {
    throw new BadRequestException('limit must be an integer from 1 to 100');
  }
  const parsed = Number(value);
  if (parsed < 1 || parsed > 100) {
    throw new BadRequestException('limit must be an integer from 1 to 100');
  }
  return parsed;
}
