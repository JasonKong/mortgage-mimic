import { Module } from '@nestjs/common';
import { CommissionAccrualService } from './commission-accrual.service';
import { CommissionsController } from './commissions.controller';

@Module({ controllers: [CommissionsController], providers: [CommissionAccrualService], exports: [CommissionAccrualService] })
export class CommissionsModule {}
