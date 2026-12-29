import {
  arTodayKey,
  fromArLocal,
  toArParts,
} from '../common/utils/ar-date.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CreateTreasuryExpenseDto,
  CreateTreasuryTransferDto,
  TreasurySupplyLineDto,
  UpdateTreasuryExpenseDto,
} from '../common/dto';
import {
  FairStatus,
  OrderStatus,
  PaymentMethod,
  SupplyCategory,
  TreasuryAccount,
  TreasuryExpenseCategory,
  TreasuryMovementDirection,
} from '../common/enums';
import {
  Order,
  OrderPayment,
  RetailSale,
  Supply,
  TreasuryAccountBalance,
  TreasuryExpense,
  TreasuryMovement,
  TreasuryOverview,
} from '../common/interfaces';
import { fairOriginLabel, SalesService } from '../sales/sales.service';
import { applyStockChange } from '../supplies/apply-stock-change.util';
import { SuppliesService } from '../supplies/supplies.service';
import { appendSupplyPriceHistory } from '../supplies/supply-price-history.util';
import { StoreChangeService } from '../store/store-change.service';
import { StoreService } from '../store/store.service';
import {
  OrderRepository,
  RetailSaleRepository,
  SupplyRepository,
  TreasuryExpenseRepository,
} from '../store/repositories';
import { supplyDisplayName } from '../supplies/supply-display-name.util';
import {
  computeDebtorBalances,
  getDebtorOutstanding,
  loanPersonName,
} from './treasury-debtor.util';
import {
  paymentFeeCents,
  paymentNetCents,
  toCents,
} from '../common/utils/money.util';
import {
  TREASURY_ACCOUNTS_ORDER,
  defaultAccountForMethod,
} from './treasury-account.util';

interface ValidatedSupplyPurchaseLine {
  supply: Supply;
  quantity: number;
  amountSpent: number;
  unitPrice: number;
}

@Injectable()
export class TreasuryService {
  constructor(
    private readonly sales: SalesService,
    private readonly expenses: TreasuryExpenseRepository,
    private readonly supplies: SupplyRepository,
    private readonly suppliesService: SuppliesService,
    private readonly storeChange: StoreChangeService,
    private readonly orders: OrderRepository,
    private readonly retailSales: RetailSaleRepository,
    private readonly store: StoreService,
  ) {}

  getOverview(): TreasuryOverview {
    const records = this.listRecords();
    const activeRecords = records.filter((record) => !record.voidedAt);
    const totalSalesIncome = this.sales.getCollectedIncome();
    const totalManualIncome = activeRecords
      .filter((record) => record.direction === TreasuryMovementDirection.INCOME)
      .reduce((sum, record) => sum + record.amount, 0);
    const totalExpenses = activeRecords
      .filter(
        (record) => record.direction === TreasuryMovementDirection.EXPENSE,
      )
      .reduce((sum, record) => sum + record.amount, 0);
    const accounts = this.buildAccountBalances(activeRecords);
    const availableBalance = accounts.reduce(
      (sum, entry) => sum + entry.balance,
      0,
    );

    return {
      availableBalance,
      totalIncome: totalSalesIncome + totalManualIncome,
      totalExpenses,
      totalSalesIncome,
      totalManualIncome,
      accounts,
      movements: this.buildMovements(records),
      expenses: records,
      recordNameSuggestions: this.listRecordNameSuggestions(),
      recipientNameSuggestions: this.listRecipientNameSuggestions(),
      debtors: computeDebtorBalances(activeRecords),
    };
  }

  getAvailableBalance(): number {
    return this.getOverview().availableBalance;
  }

  listRecords(): TreasuryExpense[] {
    return [...this.expenses.findAll()].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  listRecordNameSuggestions(): string[] {
    const names = new Set<string>();
    for (const record of this.expenses.findAll()) {
      if (record.category !== TreasuryExpenseCategory.OTHER) continue;
      const name = record.name.trim();
      if (name) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b, 'es'));
  }

  listRecipientNameSuggestions(): string[] {
    const names = new Set<string>();
    for (const record of this.expenses.findAll()) {
      if (
        record.category !== TreasuryExpenseCategory.PAYMENT &&
        record.category !== TreasuryExpenseCategory.LOAN
      ) {
        continue;
      }
      const name = record.name.trim();
      if (name) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b, 'es'));
  }

  recordExpense(data: CreateTreasuryExpenseDto): TreasuryExpense[] {
    const occurredAt = this.parseOccurredAt(data.occurredAt);
    const account = data.account ?? TreasuryAccount.CAJA;

    if (data.isSupplyPurchase) {
      return this.recordSupplyPurchaseExpense(data, occurredAt, account);
    }

    if (
      data.category === TreasuryExpenseCategory.PAYMENT ||
      data.category === TreasuryExpenseCategory.LOAN
    ) {
      return [this.recordPersonMovement(data, occurredAt, account)];
    }

    if (data.category === TreasuryExpenseCategory.LOAN_REPAYMENT) {
      return [this.recordLoanRepayment(data, occurredAt, account)];
    }

    return [this.recordSimpleMovement(data, occurredAt, account)];
  }

  updateExpense(id: string, data: UpdateTreasuryExpenseDto): TreasuryExpense {
    const current = this.requireRecord(id);
    this.assertNotVoided(current);
    if (current.category === TreasuryExpenseCategory.TRANSFER) {
      throw new BadRequestException(
        'Las transferencias no se editan; anulalas si hace falta',
      );
    }

    const occurredAt = data.occurredAt
      ? this.parseOccurredAt(data.occurredAt)
      : current.occurredAt;
    const account = data.account ?? current.account ?? TreasuryAccount.CAJA;

    if (current.category === TreasuryExpenseCategory.SUPPLY_PURCHASE) {
      return this.updateSupplyPurchase(current, data, occurredAt, account);
    }

    if (
      current.category === TreasuryExpenseCategory.PAYMENT ||
      current.category === TreasuryExpenseCategory.LOAN
    ) {
      return this.updatePersonMovement(current, data, occurredAt, account);
    }

    if (current.category === TreasuryExpenseCategory.LOAN_REPAYMENT) {
      return this.updateLoanRepayment(current, data, occurredAt, account);
    }

    return this.updateSimpleMovement(current, data, occurredAt, account);
  }

  /** Los egresos de una feria cerrada no se anulan: el cierre ya los contó (§26). */
  private assertFairAllowsVoid(record: TreasuryExpense): void {
    const ref = record.referenceId;
    if (!ref) return;
    const fairId = ref.startsWith('fair-diff-')
      ? ref.slice('fair-diff-'.length)
      : ref;
    const fair = this.store.getFairById(fairId);
    const isFairRecord =
      record.category === TreasuryExpenseCategory.FAIR || !!fair;
    if (isFairRecord && fair?.status === FairStatus.CLOSED) {
      throw new BadRequestException(
        `La feria «${fair.name}» está cerrada: sus gastos y su diferencia de caja no se pueden anular`,
      );
    }
  }

  voidExpense(id: string, reason: string): TreasuryExpense {
    const current = this.requireRecord(id);
    this.assertNotVoided(current);
    this.assertFairAllowsVoid(current);

    const trimmed = reason.trim();
    if (!trimmed) {
      throw new BadRequestException('El motivo de anulación es obligatorio');
    }
    if (trimmed.length > 255) {
      throw new BadRequestException(
        'El motivo de anulación no puede superar 255 caracteres',
      );
    }

    const voidedAt = new Date().toISOString();
    // Una transferencia se anula entera: anular una sola punta descuadra el total.
    if (
      current.category === TreasuryExpenseCategory.TRANSFER &&
      current.referenceId
    ) {
      for (const pair of this.expenses.findAll()) {
        if (
          pair.id !== current.id &&
          pair.category === TreasuryExpenseCategory.TRANSFER &&
          pair.referenceId === current.referenceId &&
          !pair.voidedAt
        ) {
          this.expenses.save({ ...pair, voidedAt, voidReason: trimmed });
        }
      }
    }

    const suppliesChanged = this.revertSupplyPurchaseIfNeeded(current);
    return this.replaceRecord(
      { ...current, voidedAt, voidReason: trimmed },
      suppliesChanged,
    );
  }

  transferBetweenAccounts(data: CreateTreasuryTransferDto): TreasuryExpense[] {
    if (data.from === data.to) {
      throw new BadRequestException(
        'La cuenta de origen y destino tienen que ser distintas',
      );
    }

    const amount = this.parsePositiveAmount(data.amount);
    const occurredAt = this.parseOccurredAt(data.occurredAt);
    const referenceId = `xfer-${this.expenses.nextId()}`;
    const label = `${this.accountLabel(data.from)} → ${this.accountLabel(data.to)}`;

    const outbound = this.createRecord(
      {
        direction: TreasuryMovementDirection.EXPENSE,
        category: TreasuryExpenseCategory.TRANSFER,
        name: 'Transferencia',
        quantity: 1,
        unitPrice: amount,
        amount,
        description: label,
        referenceId,
        account: data.from,
      },
      occurredAt,
      { persist: false },
    );

    const inbound = this.createRecord(
      {
        direction: TreasuryMovementDirection.INCOME,
        category: TreasuryExpenseCategory.TRANSFER,
        name: 'Transferencia',
        quantity: 1,
        unitPrice: amount,
        amount,
        description: label,
        referenceId,
        account: data.to,
      },
      occurredAt,
      { persist: false },
    );

    this.storeChange.recordChange({
      collections: ['treasuryExpenses'],
      realtime: {
        scopes: ['dashboard'],
        action: 'update',
        entity: 'settings',
      },
    });

    return [outbound, inbound];
  }

  removeExpense(id: string): void {
    const current = this.requireRecord(id);
    const suppliesChanged = this.revertSupplyPurchaseIfNeeded(current);

    if (!this.expenses.remove(id)) {
      throw new NotFoundException('Registro no encontrado');
    }

    // Una transferencia se borra entera: borrar una sola punta descuadra el total.
    if (
      current.category === TreasuryExpenseCategory.TRANSFER &&
      current.referenceId
    ) {
      for (const pair of this.expenses.findAll()) {
        if (
          pair.id !== current.id &&
          pair.category === TreasuryExpenseCategory.TRANSFER &&
          pair.referenceId === current.referenceId
        ) {
          this.expenses.remove(pair.id);
        }
      }
    }

    this.persistRecords(suppliesChanged, 'delete');
  }

  private buildAccountBalances(
    activeRecords: TreasuryExpense[],
  ): TreasuryAccountBalance[] {
    const balances = new Map<
      TreasuryAccount,
      { balance: number; fees: number }
    >();
    for (const account of TREASURY_ACCOUNTS_ORDER) {
      balances.set(account, { balance: 0, fees: 0 });
    }

    const add = (
      account: TreasuryAccount,
      balanceCents: number,
      feesCents = 0,
    ) => {
      const entry = balances.get(account)!;
      entry.balance += balanceCents;
      entry.fees += feesCents;
    };

    for (const order of this.orders.findAll()) {
      for (const payment of order.payments ?? []) {
        if (payment.voidedAt) continue;
        const account = this.resolvePaymentAccount(payment);
        add(account, paymentNetCents(payment), paymentFeeCents(payment));
      }
    }

    for (const sale of this.retailSales.findAll()) {
      add(
        this.resolveSaleAccount(sale),
        toCents(sale.total) - toCents(sale.fee),
        toCents(sale.fee),
      );
    }

    for (const record of activeRecords) {
      const account = this.resolveRecordAccount(record);
      const signed =
        record.direction === TreasuryMovementDirection.INCOME
          ? toCents(record.amount)
          : -toCents(record.amount);
      add(account, signed);
    }

    return TREASURY_ACCOUNTS_ORDER.map((account) => {
      const entry = balances.get(account)!;
      return {
        account,
        balance: entry.balance / 100,
        fees: entry.fees / 100,
      };
    });
  }

  private buildMovements(records: TreasuryExpense[]): TreasuryMovement[] {
    const movements: TreasuryMovement[] = [];

    for (const order of this.orders.findAll()) {
      for (const payment of order.payments ?? []) {
        movements.push(this.paymentMovement(order, payment));
      }
    }

    for (const sale of this.retailSales.findAll()) {
      movements.push(this.retailMovement(sale));
    }

    for (const record of records) {
      movements.push(this.recordMovement(record));
    }

    return movements.sort(
      (a, b) =>
        new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
    );
  }

  private paymentMovement(
    order: Order,
    payment: OrderPayment,
  ): TreasuryMovement {
    const amount = Number(payment.amount) || 0;
    const fee = Number(payment.fee) || 0;
    const kind = payment.deposit ? 'Seña' : 'Pago';
    const voided = !!payment.voidedAt;
    return {
      id: payment.id,
      source: 'order_payment',
      occurredAt: payment.createdAt,
      concept: `${kind} ${order.id} · ${order.customerName}`,
      detail: voided
        ? `Anulado: ${payment.voidReason ?? ''}`.trim()
        : order.status === OrderStatus.CANCELADO
          ? 'Pedido cancelado: a devolver o resolver'
          : payment.deposit
            ? 'Vinculada al pedido'
            : 'Pago del pedido',
      account: this.resolvePaymentAccount(payment),
      method: payment.method ?? PaymentMethod.EFECTIVO,
      amount,
      fee,
      net: amount - fee,
      voided: !!payment.voidedAt,
      voidedAt: payment.voidedAt,
      voidReason: payment.voidReason,
      orderId: order.id,
    };
  }

  private retailMovement(sale: RetailSale): TreasuryMovement {
    const amount = Number(sale.total) || 0;
    const fee = Number(sale.fee) || 0;
    return {
      id: sale.id,
      source: 'retail_sale',
      occurredAt: sale.soldAt,
      concept: sale.fairId
        ? fairOriginLabel(this.store.getFairById(sale.fairId)?.name)
        : 'Venta de mostrador',
      detail: `${sale.items.length} ${sale.items.length === 1 ? 'producto' : 'productos'}`,
      account: this.resolveSaleAccount(sale),
      method: sale.method ?? PaymentMethod.EFECTIVO,
      amount,
      fee,
      net: amount - fee,
      voided: false,
    };
  }

  private recordMovement(record: TreasuryExpense): TreasuryMovement {
    const signed =
      record.direction === TreasuryMovementDirection.INCOME
        ? Number(record.amount) || 0
        : -(Number(record.amount) || 0);
    return {
      id: record.id,
      source: 'record',
      occurredAt: record.occurredAt,
      concept: record.name,
      detail: this.recordDetail(record),
      account: this.resolveRecordAccount(record),
      amount: signed,
      fee: 0,
      net: signed,
      voided: !!record.voidedAt,
      voidedAt: record.voidedAt,
      voidReason: record.voidReason,
      recordId: record.id,
    };
  }

  /** Los gastos de feria guardados con «Feria Feria X» se muestran con el label único. */
  private recordDetail(record: TreasuryExpense): string | undefined {
    const ref = record.referenceId;
    if (
      record.category === TreasuryExpenseCategory.FAIR &&
      ref &&
      !ref.startsWith('fair-diff-')
    ) {
      const fair = this.store.getFairById(ref);
      if (fair) return fairOriginLabel(fair.name);
    }
    return record.description;
  }

  private resolvePaymentAccount(payment: OrderPayment): TreasuryAccount {
    return (
      payment.account ??
      defaultAccountForMethod(payment.method ?? PaymentMethod.EFECTIVO)
    );
  }

  private resolveSaleAccount(sale: RetailSale): TreasuryAccount {
    return (
      sale.account ??
      defaultAccountForMethod(sale.method ?? PaymentMethod.EFECTIVO)
    );
  }

  private resolveRecordAccount(record: TreasuryExpense): TreasuryAccount {
    return record.account ?? TreasuryAccount.CAJA;
  }

  private accountLabel(account: TreasuryAccount): string {
    switch (account) {
      case TreasuryAccount.MERCADO_PAGO:
        return 'Mercado Pago';
      case TreasuryAccount.BANCO:
        return 'Banco';
      case TreasuryAccount.CAJA:
      default:
        return 'Caja';
    }
  }

  private updateSimpleMovement(
    current: TreasuryExpense,
    data: UpdateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense {
    const name = (data.name ?? current.name).trim();
    if (!name) {
      throw new BadRequestException('El nombre es obligatorio');
    }

    const amount = this.parsePositiveAmount(data.amount ?? current.amount);
    const direction =
      data.direction === TreasuryMovementDirection.INCOME
        ? TreasuryMovementDirection.INCOME
        : data.direction === TreasuryMovementDirection.EXPENSE
          ? TreasuryMovementDirection.EXPENSE
          : current.direction;

    return this.replaceRecord(
      {
        ...current,
        direction,
        name,
        quantity: 1,
        unitPrice: amount,
        amount,
        account,
        occurredAt,
      },
      false,
    );
  }

  private updatePersonMovement(
    current: TreasuryExpense,
    data: UpdateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense {
    const name = (data.name ?? current.name).trim();
    if (!name) {
      throw new BadRequestException('Ingresá la persona destinataria');
    }

    const amount = this.parsePositiveAmount(data.amount ?? current.amount);
    const description =
      current.category === TreasuryExpenseCategory.PAYMENT
        ? `Pago a ${name}`
        : `Préstamo a ${name}`;

    if (current.category === TreasuryExpenseCategory.LOAN) {
      this.assertLoanCoversRepayments(current, name, amount);
    }

    return this.replaceRecord(
      {
        ...current,
        name,
        quantity: 1,
        unitPrice: amount,
        amount,
        description,
        account,
        occurredAt,
      },
      false,
    );
  }

  /** Un préstamo no puede quedar por debajo de lo que ya se devolvió. */
  private assertLoanCoversRepayments(
    current: TreasuryExpense,
    newName: string,
    newAmount: number,
  ): void {
    const active = this.expenses
      .findAll()
      .filter((record) => !record.voidedAt && record.id !== current.id);
    const check = (person: string, extraLoanCents: number) => {
      const key = loanPersonName(person).toLocaleLowerCase('es');
      let loans = extraLoanCents;
      let repaid = 0;
      for (const record of active) {
        if (loanPersonName(record.name).toLocaleLowerCase('es') !== key) {
          continue;
        }
        if (record.category === TreasuryExpenseCategory.LOAN) {
          loans += toCents(record.amount);
        } else if (record.category === TreasuryExpenseCategory.LOAN_REPAYMENT) {
          repaid += toCents(record.amount);
        }
      }
      if (loans < repaid) {
        throw new BadRequestException(
          `El préstamo no puede quedar por debajo de lo que ${person} ya devolvió`,
        );
      }
    };
    check(newName, toCents(newAmount));
    if (
      loanPersonName(newName).toLocaleLowerCase('es') !==
      loanPersonName(current.name).toLocaleLowerCase('es')
    ) {
      check(current.name, 0);
    }
  }

  private updateLoanRepayment(
    current: TreasuryExpense,
    data: UpdateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense {
    const name = (data.name ?? current.name).trim();
    if (!name) {
      throw new BadRequestException('Ingresá la persona que devuelve');
    }

    const amount = this.parsePositiveAmount(data.amount ?? current.amount);
    const outstanding = getDebtorOutstanding(
      this.listRecords().filter(
        (record) => record.id !== current.id && !record.voidedAt,
      ),
      name,
    );
    if (outstanding <= 0) {
      throw new BadRequestException('Esta persona no tiene deuda pendiente');
    }
    if (toCents(amount) > toCents(outstanding)) {
      throw new BadRequestException(
        `El monto supera la deuda pendiente (${outstanding})`,
      );
    }

    return this.replaceRecord(
      {
        ...current,
        name,
        quantity: 1,
        unitPrice: amount,
        amount,
        description: `Devolución de ${name}`,
        account,
        occurredAt,
      },
      false,
    );
  }

  private updateSupplyPurchase(
    current: TreasuryExpense,
    data: UpdateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense {
    const amount = this.parsePositiveAmount(data.amount ?? current.amount);
    const quantity = Number(data.quantity ?? current.quantity);
    const unitPrice = Number(data.unitPrice ?? current.unitPrice);
    if (quantity <= 0 || unitPrice < 0) {
      throw new BadRequestException('Revisá cantidad, gasto y valor unitario');
    }

    const supplyId = current.referenceId;
    const supply = supplyId ? this.supplies.findById(supplyId) : undefined;
    const name = supply
      ? this.supplyName(supply)
      : (data.name ?? current.name).trim();
    if (!name) {
      throw new BadRequestException('El nombre es obligatorio');
    }

    const quantityChanged =
      Math.abs(quantity - Number(current.quantity)) > 1e-9;
    const priceChanged = toCents(unitPrice) !== toCents(current.unitPrice);

    if (supplyId && !supply && (quantityChanged || priceChanged)) {
      throw new BadRequestException(
        'El insumo de esta compra ya no existe. Podés eliminarla o cambiar solo el monto y la fecha.',
      );
    }

    if (supply && (quantityChanged || priceChanged)) {
      this.syncSupplyStock(
        supply.id,
        quantity - Number(current.quantity),
        priceChanged ? unitPrice : undefined,
      );
    }

    return this.replaceRecord(
      {
        ...current,
        name,
        quantity,
        unitPrice,
        amount,
        account,
        description: supply
          ? this.purchaseDescription(supply)
          : current.description,
        occurredAt,
      },
      !!supply && (quantityChanged || priceChanged),
    );
  }

  private recordLoanRepayment(
    data: CreateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense {
    const name = data.name?.trim() ?? '';
    if (!name) {
      throw new BadRequestException('Ingresá la persona que devuelve');
    }

    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('El monto debe ser mayor a cero');
    }

    const outstanding = getDebtorOutstanding(
      this.listRecords().filter((record) => !record.voidedAt),
      name,
    );
    if (outstanding <= 0) {
      throw new BadRequestException('Esta persona no tiene deuda pendiente');
    }
    if (toCents(amount) > toCents(outstanding)) {
      throw new BadRequestException(
        `El monto supera la deuda pendiente (${outstanding})`,
      );
    }

    return this.createRecord(
      {
        direction: TreasuryMovementDirection.INCOME,
        category: TreasuryExpenseCategory.LOAN_REPAYMENT,
        name,
        quantity: 1,
        unitPrice: amount,
        amount,
        description: `Devolución de ${name}`,
        account,
      },
      occurredAt,
    );
  }

  private recordPersonMovement(
    data: CreateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense {
    const name = data.name?.trim() ?? '';
    if (!name) {
      throw new BadRequestException('Ingresá la persona destinataria');
    }

    const category = data.category;
    if (
      category !== TreasuryExpenseCategory.PAYMENT &&
      category !== TreasuryExpenseCategory.LOAN
    ) {
      throw new BadRequestException('Categoría de movimiento inválida');
    }

    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('El monto debe ser mayor a cero');
    }

    const description =
      category === TreasuryExpenseCategory.PAYMENT
        ? `Pago a ${name}`
        : `Préstamo a ${name}`;

    return this.createRecord(
      {
        direction: TreasuryMovementDirection.EXPENSE,
        category,
        name,
        quantity: 1,
        unitPrice: amount,
        amount,
        description,
        account,
      },
      occurredAt,
    );
  }

  private recordSimpleMovement(
    data: CreateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense {
    const name = data.name?.trim() ?? '';
    if (!name) {
      throw new BadRequestException('El nombre es obligatorio');
    }

    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('El monto debe ser mayor a cero');
    }

    const direction =
      data.direction === TreasuryMovementDirection.INCOME
        ? TreasuryMovementDirection.INCOME
        : TreasuryMovementDirection.EXPENSE;

    return this.createRecord(
      {
        direction,
        category: TreasuryExpenseCategory.OTHER,
        name,
        quantity: 1,
        unitPrice: amount,
        amount,
        account,
      },
      occurredAt,
    );
  }

  private recordSupplyPurchaseExpense(
    data: CreateTreasuryExpenseDto,
    occurredAt: string,
    account: TreasuryAccount,
  ): TreasuryExpense[] {
    const validatedLines = this.validateSupplyPurchaseLines(
      data.supplyLines ?? [],
      Number(data.amount),
    );

    const created = validatedLines.map((line) =>
      this.createRecord(
        {
          direction: TreasuryMovementDirection.EXPENSE,
          category: TreasuryExpenseCategory.SUPPLY_PURCHASE,
          name: this.supplyName(line.supply),
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          amount: line.amountSpent,
          description: this.purchaseDescription(line.supply),
          referenceId: line.supply.id,
          account,
        },
        occurredAt,
        { persist: false },
      ),
    );

    for (const line of validatedLines) {
      this.suppliesService.recordPurchase(
        line.supply.id,
        {
          quantityDelta: line.quantity,
          unitPrice: line.unitPrice,
        },
        { persist: false, notify: false },
      );
    }

    this.storeChange.recordChange({
      collections: ['treasuryExpenses', 'supplies'],
      realtime: {
        scopes: ['dashboard', 'supplies', 'print-jobs'],
        action: 'update',
        entity: 'supply',
      },
    });
    this.suppliesService.notifySupplyAvailability();

    return created;
  }

  private validateSupplyPurchaseLines(
    lines: TreasurySupplyLineDto[],
    totalAmount: number,
  ): ValidatedSupplyPurchaseLine[] {
    if (!lines.length) {
      throw new BadRequestException('Agregá al menos un insumo');
    }

    const totalSpentCents = lines.reduce(
      (sum, line) => sum + toCents(line.amountSpent),
      0,
    );
    if (totalSpentCents !== toCents(totalAmount)) {
      throw new BadRequestException(
        'El monto total no coincide con la suma de gastos por insumo',
      );
    }

    return lines.map((line) => {
      const supply = this.supplies.findById(line.supplyId);
      if (!supply) {
        throw new NotFoundException(`Insumo ${line.supplyId} no encontrado`);
      }

      const quantity = Number(line.quantity);
      const amountSpent = Number(line.amountSpent);
      const unitPrice = Number(line.unitPrice);

      if (quantity <= 0 || amountSpent <= 0 || unitPrice < 0) {
        throw new BadRequestException(
          'Revisá cantidad, gasto y valor unitario',
        );
      }

      return {
        supply,
        quantity,
        amountSpent,
        unitPrice,
      };
    });
  }

  private purchaseDescription(supply: Supply): string {
    const kind =
      supply.category === SupplyCategory.FDM ||
      supply.category === SupplyCategory.RESINA
        ? 'material'
        : 'insumo';
    return `Compra de ${kind}: ${this.supplyName(supply)}`;
  }

  private supplyName(supply: Supply): string {
    // La columna `name` del movimiento es de 255.
    return supplyDisplayName(supply, this.store.characteristics).slice(0, 255);
  }

  private parseOccurredAt(value: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!match) {
      throw new BadRequestException(
        'La fecha no es válida. Usá el formato AAAA-MM-DD',
      );
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    // Mediodía de Argentina: el día calendario no cambia según la zona del servidor.
    const parsed = fromArLocal(year, month, day, 12, 0, 0);
    const check = toArParts(parsed);

    if (check.year !== year || check.month !== month || check.day !== day) {
      throw new BadRequestException(
        'La fecha no es válida. Usá el formato AAAA-MM-DD',
      );
    }

    if (value.trim() > arTodayKey()) {
      throw new BadRequestException('La fecha no puede ser posterior a hoy');
    }

    return parsed.toISOString();
  }

  private requireRecord(id: string): TreasuryExpense {
    const record = this.expenses.findById(id);
    if (!record) {
      throw new NotFoundException('Registro no encontrado');
    }
    return record;
  }

  private assertNotVoided(record: TreasuryExpense): void {
    if (record.voidedAt) {
      throw new BadRequestException('Este registro ya está anulado');
    }
  }

  private linkedSupplyId(record: TreasuryExpense): string | null {
    // Una compra anulada ya revirtió su stock: no se revierte dos veces.
    if (record.voidedAt) return null;
    if (record.category !== TreasuryExpenseCategory.SUPPLY_PURCHASE) {
      return null;
    }
    if (!record.referenceId || !this.supplies.findById(record.referenceId)) {
      return null;
    }
    return record.referenceId;
  }

  /** Revierte stock de una compra de insumos; true si tocó supplies. */
  private revertSupplyPurchaseIfNeeded(record: TreasuryExpense): boolean {
    const supplyId = this.linkedSupplyId(record);
    if (!supplyId) return false;
    this.syncSupplyStock(supplyId, -Number(record.quantity));
    return true;
  }

  private parsePositiveAmount(value: number): number {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('El monto debe ser mayor a cero');
    }
    return amount;
  }

  /**
   * El alta de una compra suma stock. Editar aplica la diferencia y borrar
   * resta la cantidad anterior, para que el stock quede igual al movimiento.
   */
  private syncSupplyStock(
    supplyId: string,
    quantityDelta: number,
    unitPrice?: number,
  ): void {
    const supply = this.supplies.findById(supplyId);
    if (!supply) {
      throw new NotFoundException(`Insumo ${supplyId} no encontrado`);
    }

    const delta = Number(quantityDelta);
    const nextQuantity = Number(supply.quantity) + delta;
    if (nextQuantity < -1e-6) {
      throw new BadRequestException(
        'El stock del insumo no alcanza para revertir esta compra',
      );
    }

    const previousQuantity = Number(supply.quantity);
    const price = unitPrice !== undefined ? Number(unitPrice) : undefined;
    const unitPriceChanged =
      price !== undefined && toCents(price) !== toCents(supply.unitPrice);

    if (unitPriceChanged) {
      supply.unitPrice = price!;
      supply.priceFromSettings = false;
      supply.priceHistory = appendSupplyPriceHistory(
        supply.priceHistory,
        price,
      );
    }

    const reason = delta < 0 ? 'purchase_revert' : 'purchase';
    applyStockChange(this.store, supply, delta, reason);
    const saved = this.supplies.save(supply);
    this.suppliesService.noteStockChange(previousQuantity, saved);
  }

  private replaceRecord(
    expense: TreasuryExpense,
    suppliesChanged: boolean,
  ): TreasuryExpense {
    const saved = this.expenses.save(expense);
    this.persistRecords(suppliesChanged, 'update');
    return saved;
  }

  private persistRecords(
    suppliesChanged: boolean,
    action: 'update' | 'delete',
  ): void {
    this.storeChange.recordChange({
      collections: suppliesChanged
        ? ['treasuryExpenses', 'supplies']
        : ['treasuryExpenses'],
      realtime: {
        scopes: suppliesChanged
          ? ['dashboard', 'supplies', 'print-jobs']
          : ['dashboard'],
        action,
        entity: suppliesChanged ? 'supply' : 'settings',
      },
    });
    if (suppliesChanged) {
      this.suppliesService.notifySupplyAvailability();
    }
  }

  private createRecord(
    data: Omit<TreasuryExpense, 'id' | 'occurredAt' | 'createdAt'>,
    occurredAt: string,
    options: { persist?: boolean } = {},
  ): TreasuryExpense {
    const persist = options.persist !== false;
    const now = new Date().toISOString();
    const expense = this.expenses.create({
      id: this.expenses.nextId(),
      ...data,
      account: data.account ?? TreasuryAccount.CAJA,
      occurredAt,
      createdAt: now,
    });

    if (persist) {
      this.storeChange.recordChange({
        collections: ['treasuryExpenses'],
        realtime: {
          scopes: ['dashboard'],
          action: 'update',
          entity: 'settings',
        },
      });
    }

    return expense;
  }
}
