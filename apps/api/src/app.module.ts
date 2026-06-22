import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { ScoringModule } from './scoring/scoring.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { EmployeesModule } from './employees/employees.module';
import { ProjectsModule } from './projects/projects.module';
import { PeriodsModule } from './periods/periods.module';
import { RubricModule } from './rubric/rubric.module';
import { ReportsModule } from './reports/reports.module';
import { TimelinesModule } from './timelines/timelines.module';
import { LeaveModule } from './leave/leave.module';
import { FeedbackModule } from './feedback/feedback.module';
import { AskerModule } from './asker/asker.module';
import { EmploymentModule } from './employment/employment.module';
import { StagesModule } from './stages/stages.module';
import { SalesModule } from './sales/sales.module';
import { WorkSessionsModule } from './worksessions/worksessions.module';
import { PayrollModule } from './payroll/payroll.module';
import { GoalsModule } from './goals/goals.module';
import { TasksModule } from './tasks/tasks.module';
import { UpcomingModule } from './upcoming/upcoming.module';
import { SalesCompaniesModule } from './salescompanies/salescompanies.module';
import { HolidaysModule } from './holidays/holidays.module';
import { BillingModule } from './billing/billing.module';
import { BillableModule } from './billable/billable.module';
import { HealthController } from './common/health.controller';
import { JwtAuthGuard } from './common/jwt-auth.guard';
import { RolesGuard } from './common/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Global per-IP rate limit (100 req/60s) as a volumetric-abuse backstop. /auth/login adds a
    // tighter per-route limit; the account-lockout in AuthService stays as the cross-IP defense.
    // In-memory store is fine for a single instance; move to a shared store if scaled out.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    PrismaModule,
    CommonModule,
    ScoringModule,
    AuthModule,
    UsersModule,
    EmployeesModule,
    ProjectsModule,
    PeriodsModule,
    RubricModule,
    ReportsModule,
    TimelinesModule,
    LeaveModule,
    FeedbackModule,
    AskerModule,
    EmploymentModule,
    StagesModule,
    SalesModule,
    WorkSessionsModule,
    PayrollModule,
    GoalsModule,
    TasksModule,
    UpcomingModule,
    SalesCompaniesModule,
    HolidaysModule,
    BillingModule,
    BillableModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: rate-limit first (covers @Public() routes too), then authenticate, then authorize.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
