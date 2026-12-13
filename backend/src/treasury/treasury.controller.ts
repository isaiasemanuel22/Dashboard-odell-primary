import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { canActAsAdmin } from '../auth/admin.util';
import {
  CreateTreasuryExpenseDto,
  CreateTreasuryTransferDto,
  UpdateTreasuryExpenseDto,
  VoidTreasuryExpenseDto,
} from '../common/dto';
import {
  TreasuryExpenseCategory,
  TreasuryMovementDirection,
} from '../common/enums';
import { AppConfigService } from '../config/app-config.service';
import { UserAccessService } from '../users/user-access.service';
import { TreasuryService } from './treasury.service';

/** Egreso común: no es compra de insumos, pago, préstamo, devolución ni ingreso. */
function isPlainExpense(data: CreateTreasuryExpenseDto): boolean {
  return (
    !data.isSupplyPurchase &&
    data.category !== TreasuryExpenseCategory.PAYMENT &&
    data.category !== TreasuryExpenseCategory.LOAN &&
    data.category !== TreasuryExpenseCategory.LOAN_REPAYMENT &&
    data.direction !== TreasuryMovementDirection.INCOME
  );
}

@Controller('treasury')
export class TreasuryController {
  constructor(
    private readonly treasuryService: TreasuryService,
    private readonly userAccess: UserAccessService,
    private readonly config: AppConfigService,
  ) {}

  @Get()
  getOverview() {
    return this.treasuryService.getOverview();
  }

  @Post('expenses')
  async createExpense(
    @Req() request: Request,
    @Body() data: CreateTreasuryExpenseDto,
  ) {
    // §22: solo admin carga egresos.
    if (
      isPlainExpense(data) &&
      !(await canActAsAdmin(request, this.config.requireAuth, this.userAccess))
    ) {
      throw new ForbiddenException(
        'Solo un administrador puede cargar egresos',
      );
    }
    return this.treasuryService.recordExpense(data);
  }

  @Patch('expenses/:id')
  updateExpense(
    @Param('id') id: string,
    @Body() data: UpdateTreasuryExpenseDto,
  ) {
    return this.treasuryService.updateExpense(id, data);
  }

  @Post('expenses/:id/void')
  voidExpense(@Param('id') id: string, @Body() body: VoidTreasuryExpenseDto) {
    return this.treasuryService.voidExpense(id, body.reason);
  }

  @Post('transfers')
  createTransfer(@Body() data: CreateTreasuryTransferDto) {
    return this.treasuryService.transferBetweenAccounts(data);
  }

  @Delete('expenses/:id')
  removeExpense(@Param('id') id: string) {
    this.treasuryService.removeExpense(id);
    return { deleted: true };
  }
}
