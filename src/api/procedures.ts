import { db } from "@/api/db";
import { env } from "@/lib/env";
import { getAuth } from "@adaptive-ai/sdk/server";

// Helper: get current date string in Asia/Shanghai timezone (YYYY-MM-DD)
function getTodayDateString(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Shanghai",
  });
}

// Helper: get current time in Asia/Shanghai
function getNowInShanghai(): Date {
  return new Date();
}

// Health check
export async function health() {
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
    db: await db.$queryRaw`SELECT 1 as result`
      .then(() => "connected")
      .catch(() => "disconnected"),
    env: env.VITE_NODE_ENV,
  };
}

// Get today's check-in record for current user
export async function getTodayRecord() {
  const auth = await getAuth();
  if (!auth?.userId) throw new Error("Unauthorized");

  const today = getTodayDateString();

  const record = await db.checkInRecord.findUnique({
    where: {
      userId_date: {
        userId: auth.userId,
        date: today,
      },
    },
  });

  return record;
}

// Clock in (上班打卡)
export async function checkIn() {
  const auth = await getAuth();
  if (!auth?.userId) throw new Error("Unauthorized");

  // Ensure user exists in db
  await db.user.upsert({
    where: { id: auth.userId },
    update: {},
    create: { id: auth.userId },
  });

  const today = getTodayDateString();
  const now = getNowInShanghai();

  // Check if already clocked in today
  const existing = await db.checkInRecord.findUnique({
    where: {
      userId_date: {
        userId: auth.userId,
        date: today,
      },
    },
  });

  if (existing) {
    throw new Error("今天已经打过上班卡了");
  }

  const record = await db.checkInRecord.create({
    data: {
      userId: auth.userId,
      date: today,
      checkInTime: now,
    },
  });

  return record;
}

// Clock out (下班打卡)
export async function checkOut() {
  const auth = await getAuth();
  if (!auth?.userId) throw new Error("Unauthorized");

  const today = getTodayDateString();
  const now = getNowInShanghai();

  // Check if clocked in today
  const existing = await db.checkInRecord.findUnique({
    where: {
      userId_date: {
        userId: auth.userId,
        date: today,
      },
    },
  });

  if (!existing) {
    throw new Error("今天还没有打上班卡");
  }

  if (existing.checkOutTime) {
    throw new Error("今天已经打过下班卡了");
  }

  // Calculate work hours
  const workHours =
    (now.getTime() - existing.checkInTime.getTime()) / (1000 * 60 * 60);

  const record = await db.checkInRecord.update({
    where: { id: existing.id },
    data: {
      checkOutTime: now,
      workHours: Math.round(workHours * 100) / 100,
    },
  });

  return record;
}

// Get recent records (default 30)
export async function getRecentRecords(limit?: number) {
  const auth = await getAuth();
  if (!auth?.userId) throw new Error("Unauthorized");

  const records = await db.checkInRecord.findMany({
    where: { userId: auth.userId },
    orderBy: { date: "desc" },
    take: limit ?? 30,
  });

  return records;
}

// Get monthly statistics
export async function getMonthlyStats(year: number, month: number) {
  const auth = await getAuth();
  if (!auth?.userId) throw new Error("Unauthorized");

  // Build date range strings for the month
  const monthStr = String(month).padStart(2, "0");
  const startDate = `${year}-${monthStr}-01`;

  // Last day of the month
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${monthStr}-${String(lastDay).padStart(2, "0")}`;

  const records = await db.checkInRecord.findMany({
    where: {
      userId: auth.userId,
      date: {
        gte: startDate,
        lte: endDate,
      },
    },
    orderBy: { date: "asc" },
  });

  // Count attendance days (days with check-in)
  const attendanceDays = records.length;

  // Total work hours (only completed records)
  const completedRecords = records.filter((r) => r.workHours !== null);
  const totalWorkHours = completedRecords.reduce(
    (sum, r) => sum + (r.workHours ?? 0),
    0,
  );

  // Average hours per day
  const avgWorkHours =
    completedRecords.length > 0 ? totalWorkHours / completedRecords.length : 0;

  // Abnormal days: worked but less than 8 hours
  const shortDays = completedRecords.filter(
    (r) => (r.workHours ?? 0) < 8,
  ).length;

  return {
    year,
    month,
    attendanceDays,
    totalWorkHours: Math.round(totalWorkHours * 100) / 100,
    avgWorkHours: Math.round(avgWorkHours * 100) / 100,
    shortDays,
    records,
  };
}
