import { db } from "@/api/db";
import { env } from "@/lib/env";

// Helper: get current date string in Asia/Shanghai timezone (YYYY-MM-DD)
function getTodayDateString(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Shanghai",
  });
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

// Ensure anonymous user exists by deviceId
async function ensureAnonUser(deviceId: string, name: string) {
  return await db.user.upsert({
    where: { id: deviceId },
    update: { name },
    create: { id: deviceId, name },
  });
}

// Get today's check-in record for device
export async function getTodayRecord(deviceId: string) {
  if (!deviceId) throw new Error("缺少设备ID");
  const today = getTodayDateString();
  return await db.checkInRecord.findUnique({
    where: { userId_date: { userId: deviceId, date: today } },
  });
}

// Clock in (上班打卡)
export async function checkIn(deviceId: string, name: string) {
  if (!deviceId) throw new Error("缺少设备ID");
  if (!name) throw new Error("请先输入姓名");

  await ensureAnonUser(deviceId, name);

  const today = getTodayDateString();
  const now = new Date();

  const existing = await db.checkInRecord.findUnique({
    where: { userId_date: { userId: deviceId, date: today } },
  });

  if (existing) throw new Error("今天已经打过上班卡了");

  return await db.checkInRecord.create({
    data: { userId: deviceId, date: today, checkInTime: now },
  });
}

// Clock out (下班打卡)
export async function checkOut(deviceId: string) {
  if (!deviceId) throw new Error("缺少设备ID");

  const today = getTodayDateString();
  const now = new Date();

  const existing = await db.checkInRecord.findUnique({
    where: { userId_date: { userId: deviceId, date: today } },
  });

  if (!existing) throw new Error("今天还没有打上班卡");
  if (existing.checkOutTime) throw new Error("今天已经打过下班卡了");

  const workHours =
    (now.getTime() - existing.checkInTime.getTime()) / (1000 * 60 * 60);

  return await db.checkInRecord.update({
    where: { id: existing.id },
    data: {
      checkOutTime: now,
      workHours: Math.round(workHours * 100) / 100,
    },
  });
}

// Get recent records
export async function getRecentRecords(deviceId: string, limit?: number) {
  if (!deviceId) throw new Error("缺少设备ID");
  return await db.checkInRecord.findMany({
    where: { userId: deviceId },
    orderBy: { date: "desc" },
    take: limit ?? 20,
  });
}

// Get monthly statistics
export async function getMonthlyStats(
  deviceId: string,
  year: number,
  month: number,
) {
  if (!deviceId) throw new Error("缺少设备ID");

  const monthStr = String(month).padStart(2, "0");
  const startDate = `${year}-${monthStr}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${monthStr}-${String(lastDay).padStart(2, "0")}`;

  const records = await db.checkInRecord.findMany({
    where: {
      userId: deviceId,
      date: { gte: startDate, lte: endDate },
    },
    orderBy: { date: "asc" },
  });

  const attendanceDays = records.length;
  const completedRecords = records.filter((r) => r.workHours !== null);
  const totalWorkHours = completedRecords.reduce(
    (sum, r) => sum + (r.workHours ?? 0),
    0,
  );
  const avgWorkHours =
    completedRecords.length > 0 ? totalWorkHours / completedRecords.length : 0;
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
