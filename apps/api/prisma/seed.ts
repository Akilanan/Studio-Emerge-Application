/**
 * Seed the database from the verified source workbook (DOMAIN_SPEC §5) and the shared scoring engine's
 * DEFAULT_RUBRIC (single source of truth for bands/weights/formulas). Idempotent: safe to re-run.
 *
 * Run with: npm run prisma:seed  (uses tsx)
 */
import { DetailerLevel, MetricInputType, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import {
  computeDrawingScore,
  DEFAULT_RUBRIC,
  METRIC_DISPLAY_NAMES,
  METRIC_INPUT_TYPES,
  type DrawingInput,
} from '@detailer/scoring';

const prisma = new PrismaClient();

const ALL_METRICS: string[] = [
  'QC1',
  'QC2',
  'EXTERNAL_ERROR',
  'RFI_NOT_CAPTURED',
  'PRESENTATION',
  'RFI_PREPARATION',
  'TIMELINE',
  'ERROR_DISCUSSION',
  'ARCH_QC2',
  'ARCH_PRESENTATION',
];

async function main() {
  console.log('Seeding…');

  // 1) Metrics
  for (const key of ALL_METRICS) {
    await prisma.metric.upsert({
      where: { key },
      update: { displayName: METRIC_DISPLAY_NAMES[key], inputType: METRIC_INPUT_TYPES[key] as MetricInputType },
      create: { key, displayName: METRIC_DISPLAY_NAMES[key], inputType: METRIC_INPUT_TYPES[key] as MetricInputType },
    });
  }
  const metrics = await prisma.metric.findMany();
  const metricId = new Map<string, string>(metrics.map((m) => [m.key, m.id]));

  // 2) Bootstrap admin login (username + password). This is the ONLY seeded account — the admin
  //    logs in and provisions every other person's user ID + password from the in-app Users screen.
  //    The password is set on first creation only; existing passwords are never reset by the seed.
  const adminUsername = process.env.SEED_ADMIN_USERNAME?.trim() || 'admin';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const existingAdmin = await prisma.user.findUnique({ where: { username: adminUsername } });
  // A password is only required when we must create the admin or repair one that has none.
  // Never fall back to a guessable default (e.g. admin12345) on a public deploy — refuse to seed.
  if ((!existingAdmin || !existingAdmin.passwordHash) && (!adminPassword || adminPassword.length < 8)) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must be set (>=8 chars) to create the bootstrap admin. ' +
        'Provide it in the environment before seeding, e.g. SEED_ADMIN_PASSWORD=... npm run db:seed',
    );
  }
  let admin: { id: string };
  if (existingAdmin) {
    // Keep the admin active; set a password only if it doesn't have one yet — e.g. a database
    // migrated from the old PIN-only seed, where the admin could no longer sign in otherwise.
    admin = await prisma.user.update({
      where: { id: existingAdmin.id },
      data: {
        role: Role.ADMIN,
        isActive: true,
        ...(existingAdmin.passwordHash ? {} : { passwordHash: await bcrypt.hash(adminPassword!, 10) }),
      },
    });
  } else {
    admin = await prisma.user.create({
      data: {
        username: adminUsername,
        passwordHash: await bcrypt.hash(adminPassword!, 10),
        email: process.env.SEED_ADMIN_EMAIL ?? null,
        displayName: 'Administrator',
        role: Role.ADMIN,
      },
    });
  }

  // Remove the legacy demo role accounts (senior/junior) if they linger from an older seed.
  // They had only PINs (now dropped) so they can no longer log in; delete them, or deactivate
  // if a foreign-key reference makes a hard delete unsafe.
  for (const username of ['senior', 'junior']) {
    const stale = await prisma.user.findUnique({ where: { username } });
    if (!stale) continue;
    try {
      await prisma.user.delete({ where: { id: stale.id } });
    } catch {
      await prisma.user.update({ where: { id: stale.id }, data: { isActive: false } });
    }
  }

  // 3) Rubric version 2026-v1 (active), bands/weights/formulas from the engine default.
  const existingVersion = await prisma.rubricVersion.findUnique({
    where: { versionLabel: DEFAULT_RUBRIC.versionLabel },
  });
  let versionId: string;
  if (existingVersion) {
    versionId = existingVersion.id;
  } else {
    const version = await prisma.rubricVersion.create({
      data: { versionLabel: DEFAULT_RUBRIC.versionLabel, isActive: true, createdById: admin.id },
    });
    versionId = version.id;
    await prisma.rubricBand.createMany({
      data: DEFAULT_RUBRIC.bands.map((b) => ({
        rubricVersionId: versionId,
        metricId: metricId.get(b.metric)!,
        minValue: b.minValue,
        maxValue: b.maxValue,
        scorePercent: b.scorePercent,
      })),
    });
    await prisma.roleKraWeight.createMany({
      data: DEFAULT_RUBRIC.weights.map((w) => ({
        rubricVersionId: versionId,
        detailerLevel: w.level as DetailerLevel,
        metricId: metricId.get(w.metric)!,
        weightage: w.weightage,
      })),
    });
    await prisma.roleScoreFormula.createMany({
      data: DEFAULT_RUBRIC.formulas.map((f) => ({
        rubricVersionId: versionId,
        detailerLevel: f.level as DetailerLevel,
        secondaryMetricId: f.secondaryMetric ? metricId.get(f.secondaryMetric)! : null,
        shopWeight: f.shopWeight,
        secondaryWeight: f.secondaryWeight,
      })),
    });
  }

  // 4-6) Demo data (sample projects, employees, and appraisal history). Skipped when SEED_DEMO=false
  //      (production), where only the admin + metrics + rubric above are needed; the admin then
  //      creates real employees/projects in-app. The demo names/figures are NOT real-person PII.
  const seedDemo = (process.env.SEED_DEMO ?? 'true').toLowerCase() !== 'false';
  if (seedDemo) {
    // 4) Projects
    const projectDefs = [
      { code: 'TASMAN-E', name: 'Sample Project A' },
      { code: 'sample_project_b', name: 'Sample Project B' },
      { code: 'Sample Project C', name: 'Sample Project C' },
      { code: '850-TURK', name: 'Sample Project D' },
      { code: 'RNH', name: 'RNH' }, // Architecture project
    ];
    const projects: Record<string, string> = {};
    for (const p of projectDefs) {
      const proj = await prisma.project.upsert({
        where: { code: p.code },
        update: { name: p.name },
        create: { code: p.code, name: p.name },
      });
      projects[p.code] = proj.id;
    }

    // 5) Employees
    const employeeDefs = [
      { code: 'EMP-DEMO-DETAILER-03', fullName: 'Demo Detailer 03', level: DetailerLevel.JUNIOR },
      { code: 'EMP-DEMO-DETAILER-01', fullName: 'Demo Detailer 01', level: DetailerLevel.SENIOR },
      { code: 'EMP-demo_detailer_02', fullName: 'Demo Detailer 02', level: DetailerLevel.SENIOR },
      // Architecture department
      { code: 'EMP-demo_architect_03', fullName: 'Demo Architect 03', level: DetailerLevel.JUNIOR_ARCHITECT },
      { code: 'EMP-demo_architect_02', fullName: 'Demo Architect 02', level: DetailerLevel.JUNIOR_ARCHITECT },
      { code: 'EMP-NITHYA', fullName: 'Nithya', level: DetailerLevel.JUNIOR_ARCHITECT },
      { code: 'EMP-demo_architect_04', fullName: 'Demo Architect 04', level: DetailerLevel.SENIOR_ARCHITECT },
    ];
    const employees: Record<string, string> = {};
    for (const e of employeeDefs) {
      const emp = await prisma.employee.upsert({
        where: { employeeCode: e.code },
        update: { fullName: e.fullName, detailerLevel: e.level },
        create: { employeeCode: e.code, fullName: e.fullName, detailerLevel: e.level },
      });
      employees[e.code] = emp.id;
    }

    // 6) Sample appraisal data for demo_detailer_03 (fiscal 2026, April) — reproduces the verified 0.68 yearly.
    await seeddemo_detailer_032026(versionId, metricId, projects, employees['EMP-DEMO-DETAILER-03']!, admin.id);
    await seeddemo_detailer_012026(versionId, metricId, projects, employees['EMP-DEMO-DETAILER-01']!, admin.id);

    // Architecture sample data (verified vs the Architecture workbook: drawings score 0.56 / 0.74).
    await seedArchitect(versionId, metricId, projects, employees['EMP-demo_architect_03']!, DetailerLevel.JUNIOR_ARCHITECT, admin.id, 2);
    await seedArchitect(versionId, metricId, projects, employees['EMP-demo_architect_02']!, DetailerLevel.JUNIOR_ARCHITECT, admin.id, 2);
    await seedArchitect(versionId, metricId, projects, employees['EMP-NITHYA']!, DetailerLevel.JUNIOR_ARCHITECT, admin.id, 1);
    await seedArchitect(versionId, metricId, projects, employees['EMP-demo_architect_04']!, DetailerLevel.SENIOR_ARCHITECT, admin.id, 2);
  }

  console.log('Seed complete.');
  console.log(`  Bootstrap admin user ID: ${adminUsername}${existingAdmin ? ' (already existed; password unchanged)' : ''}`);
  console.log(`  Demo data: ${seedDemo ? 'seeded' : 'skipped (SEED_DEMO=false)'}`);
  console.log('  Sign in, change the admin password, then add everyone else from the in-app Users screen.');
}

interface DrawSpec {
  project: string;
  shopName: string;
  revision: string;
  date: string;
  estimateMinutes: number;
  detailingMinutes: number;
  counts: DrawingInput['counts'];
}

async function ensurePeriod(employeeId: string, year: number, periodIndex: number, label: string, start: string, end: string) {
  return prisma.appraisalPeriod.upsert({
    where: { employeeId_year_periodIndex: { employeeId, year, periodIndex } },
    update: {},
    create: {
      employeeId,
      year,
      periodIndex,
      label,
      startDate: new Date(start),
      endDate: new Date(end),
    },
  });
}

async function addDrawing(
  periodId: string,
  level: DetailerLevel,
  versionId: string,
  metricId: Map<string, string>,
  projectId: string,
  spec: DrawSpec,
  userId: string,
) {
  // Skip if a drawing with the same shop name already exists in this period (idempotency).
  const exists = await prisma.drawingEvaluation.findFirst({
    where: { periodId, shopName: spec.shopName, deletedAt: null },
  });
  if (exists) return;

  const scored = computeDrawingScore(
    {
      level: level as DrawingInput['level'],
      counts: spec.counts,
      estimateMinutes: spec.estimateMinutes,
      detailingMinutes: spec.detailingMinutes,
    },
    DEFAULT_RUBRIC,
  );

  await prisma.drawingEvaluation.create({
    data: {
      periodId,
      projectId,
      shopName: spec.shopName,
      revision: spec.revision,
      qcReviewer: 'TN',
      drawingDate: new Date(spec.date),
      estimateMinutes: spec.estimateMinutes,
      detailingMinutes: spec.detailingMinutes,
      rubricVersionId: versionId,
      computedScore: scored.total,
      maxScore: scored.maxScore,
      createdById: userId,
      updatedById: userId,
      scores: {
        create: scored.lineItems.map((li) => ({
          metricId: metricId.get(li.metric)!,
          rawValue: li.rawValue,
          weightage: li.weightage,
          bandPercent: li.bandPercent,
          weightedPercent: li.weightedPercent,
        })),
      },
    },
  });
}

async function seeddemo_detailer_032026(
  versionId: string,
  metricId: Map<string, string>,
  projects: Record<string, string>,
  employeeId: string,
  userId: string,
) {
  const p1 = await ensurePeriod(employeeId, 2026, 1, 'Apr 01 – Apr 15', '2026-04-01', '2026-04-15');
  const p2 = await ensurePeriod(employeeId, 2026, 2, 'Apr 16 – Apr 30', '2026-04-16', '2026-04-30');

  // Period 1 — two perfect drawings -> 0.90 average.
  for (const shop of ['Bottom of Mat Foundation', 'Top of Mat Foundation']) {
    await addDrawing(p1.id, DetailerLevel.JUNIOR, versionId, metricId, projects['TASMAN-E']!, {
      project: 'TASMAN-E',
      shopName: shop,
      revision: 'R3',
      date: '2026-04-10',
      estimateMinutes: 150,
      detailingMinutes: 135,
      counts: { QC1: 0, QC2: 0, PRESENTATION: 0 },
    }, userId);
  }

  // Period 2 — the verified sample_project_b fixtures -> 0.32, 0.33, 0.54, 0.65 (avg 0.46).
  const p2specs: DrawSpec[] = [
    { project: 'sample_project_b', shopName: 'Top of Mat Foundation - Seg 1', revision: 'R0', date: '2026-04-20', estimateMinutes: 120, detailingMinutes: 120, counts: { QC1: 15, QC2: 4, PRESENTATION: 49 } },
    { project: 'sample_project_b', shopName: 'Bottom of Mat Foundation - Seg 1', revision: 'R0', date: '2026-04-20', estimateMinutes: 120, detailingMinutes: 120, counts: { QC1: 15, QC2: 3, PRESENTATION: 18 } },
    { project: 'sample_project_b', shopName: 'Top of Mat Foundation - Seg 8', revision: 'R0', date: '2026-04-22', estimateMinutes: 120, detailingMinutes: 120, counts: { QC1: 13, QC2: 0, PRESENTATION: 15 } },
    { project: 'sample_project_b', shopName: 'Bottom of Mat Foundation - Seg 8', revision: 'R0', date: '2026-04-22', estimateMinutes: 120, detailingMinutes: 120, counts: { QC1: 9, QC2: 0, PRESENTATION: 15 } },
  ];
  for (const spec of p2specs) {
    await addDrawing(p2.id, DetailerLevel.JUNIOR, versionId, metricId, projects[spec.project]!, spec, userId);
  }
}

async function seeddemo_detailer_012026(
  versionId: string,
  metricId: Map<string, string>,
  projects: Record<string, string>,
  employeeId: string,
  userId: string,
) {
  const p1 = await ensurePeriod(employeeId, 2026, 1, 'Apr 01 – Apr 15', '2026-04-01', '2026-04-15');

  const specs: DrawSpec[] = [
    { project: 'Sample Project C', shopName: 'Level 2 - Top of Slab', revision: 'R7', date: '2026-04-03', estimateMinutes: 120, detailingMinutes: 90, counts: { EXTERNAL_ERROR: 0, RFI_NOT_CAPTURED: 0 } },
    { project: 'Sample Project C', shopName: 'Level 3 - Top of Slab', revision: 'R6', date: '2026-04-03', estimateMinutes: 120, detailingMinutes: 105, counts: { EXTERNAL_ERROR: 0, RFI_NOT_CAPTURED: 0 } },
    { project: '850-TURK', shopName: 'Level 8 - Top of Slab', revision: 'R1', date: '2026-04-06', estimateMinutes: 960, detailingMinutes: 925, counts: { EXTERNAL_ERROR: 1, RFI_NOT_CAPTURED: 0 } },
  ];
  for (const spec of specs) {
    await addDrawing(p1.id, DetailerLevel.SENIOR, versionId, metricId, projects[spec.project]!, spec, userId);
  }

  // Error Discussion: 1 in the period -> 100%.
  const edMetric = metricId.get('ERROR_DISCUSSION')!;
  await prisma.secondaryTrackEntry.upsert({
    where: { periodId_metricId: { periodId: p1.id, metricId: edMetric } },
    update: { rawValue: 1, bandPercent: 1.0 },
    create: { periodId: p1.id, metricId: edMetric, rawValue: 1, bandPercent: 1.0 },
  });
}

async function seedArchitect(
  versionId: string,
  metricId: Map<string, string>,
  projects: Record<string, string>,
  employeeId: string,
  level: DetailerLevel,
  userId: string,
  nDrawings: number,
) {
  const p = await ensurePeriod(employeeId, 2025, 23, 'Mar 01 – Mar 15', '2026-03-01', '2026-03-15');
  // As-built Architecture drawings (RNH). detailingMinutes sets the timeline delay so the scores
  // reproduce the workbook: drawing 1 -> 0.56, drawing 2 -> 0.74.
  const specs: DrawSpec[] = [
    { project: 'RNH', shopName: 'Submittal 1', revision: 'R1', date: '2026-03-04', estimateMinutes: 0, detailingMinutes: 240, counts: { QC1: 5, ARCH_QC2: 1, ARCH_PRESENTATION: 4 } },
    { project: 'RNH', shopName: 'Submittal 2', revision: 'R1', date: '2026-03-04', estimateMinutes: 0, detailingMinutes: 120, counts: { QC1: 5, ARCH_QC2: 0, ARCH_PRESENTATION: 2 } },
  ];
  for (const spec of specs.slice(0, nDrawings)) {
    await addDrawing(p.id, level, versionId, metricId, projects[spec.project]!, spec, userId);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
