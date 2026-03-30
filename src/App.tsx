import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "@/lib/client";
import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

// ── helpers ──────────────────────────────────────────────────────────────────

function formatTime(date: Date | string): string {
  return new Date(date).toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  return `${y}年${m}月${d}日`;
}

function formatHours(hours: number | null | undefined): string {
  if (hours == null) return "--";
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (m === 0) return `${h}小时`;
  return `${h}小时${m}分`;
}

function getCurrentYearMonth(): { year: number; month: number } {
  const now = new Date();
  const s = now.toLocaleDateString("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "numeric",
  });
  const parts = s.replace("年", "/").replace("月", "").split("/");
  return { year: parseInt(parts[0]), month: parseInt(parts[1]) };
}

function getDayOfWeek(dateStr: string): string {
  const days = ["日", "一", "二", "三", "四", "五", "六"];
  const d = new Date(dateStr + "T00:00:00+08:00");
  return `周${days[d.getDay()]}`;
}

// Generate or retrieve a stable device ID stored in localStorage
function getOrCreateDeviceId(): string {
  let id = localStorage.getItem("checkin_device_id");
  if (!id) {
    id = "dev_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem("checkin_device_id", id);
  }
  return id;
}

// ── sub-components ────────────────────────────────────────────────────────────

function StatCard({
  title,
  value,
  sub,
  icon,
}: {
  title: string;
  value: string;
  sub?: string;
  icon: string;
}) {
  return (
    <Card className="flex-1 min-w-[120px]">
      <CardContent className="p-4 text-center">
        <div className="text-2xl mb-1">{icon}</div>
        <div className="text-xl font-bold">{value}</div>
        <div className="text-xs text-muted-foreground mt-1">{title}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}

// ── setup screen (name input) ─────────────────────────────────────────────────

function SetupScreen({ onDone }: { onDone: (name: string) => void }) {
  const [input, setInput] = useState("");
  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardContent className="p-8 space-y-6 text-center">
          <div className="text-4xl">👤</div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold">欢迎使用打卡系统</h1>
            <p className="text-sm text-muted-foreground">请输入你的姓名，以便记录打卡信息</p>
          </div>
          <div className="space-y-3">
            <Input
              placeholder="请输入姓名"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && input.trim()) onDone(input.trim());
              }}
              className="text-center text-base h-12"
              autoFocus
            />
            <Button
              className="w-full h-12 text-base font-semibold"
              disabled={!input.trim()}
              onClick={() => onDone(input.trim())}
            >
              开始打卡 →
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

// ── main app ──────────────────────────────────────────────────────────────────

export default function App() {
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [userName, setUserName] = useState<string | null>(
    () => localStorage.getItem("checkin_user_name"),
  );
  const [now, setNow] = useState(new Date());
  const queryClient = useQueryClient();
  const { year, month } = getCurrentYearMonth();

  // Tick clock every second
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Handle name setup
  function handleNameDone(name: string) {
    localStorage.setItem("checkin_user_name", name);
    setUserName(name);
  }

  // Show setup screen if no name yet
  if (!userName) {
    return <SetupScreen onDone={handleNameDone} />;
  }

  return <CheckInApp deviceId={deviceId} userName={userName} now={now} year={year} month={month} onChangeName={() => {
    localStorage.removeItem("checkin_user_name");
    setUserName(null);
  }} queryClient={queryClient} />;
}

// ── check-in app (after name is set) ─────────────────────────────────────────

function CheckInApp({
  deviceId,
  userName,
  now,
  year,
  month,
  onChangeName,
  queryClient,
}: {
  deviceId: string;
  userName: string;
  now: Date;
  year: number;
  month: number;
  onChangeName: () => void;
  queryClient: ReturnType<typeof useQueryClient>;
}) {
  const todayQuery = useQuery({
    queryKey: ["todayRecord", deviceId],
    queryFn: () => client.getTodayRecord(deviceId),
    refetchOnWindowFocus: true,
  });

  const recentQuery = useQuery({
    queryKey: ["recentRecords", deviceId],
    queryFn: () => client.getRecentRecords(deviceId, 20),
  });

  const statsQuery = useQuery({
    queryKey: ["monthlyStats", deviceId, year, month],
    queryFn: () => client.getMonthlyStats(deviceId, year, month),
  });

  const checkInMutation = useMutation({
    mutationFn: () => client.checkIn(deviceId, userName),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["todayRecord", deviceId] });
      queryClient.invalidateQueries({ queryKey: ["recentRecords", deviceId] });
      queryClient.invalidateQueries({ queryKey: ["monthlyStats", deviceId] });
    },
  });

  const checkOutMutation = useMutation({
    mutationFn: () => client.checkOut(deviceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["todayRecord", deviceId] });
      queryClient.invalidateQueries({ queryKey: ["recentRecords", deviceId] });
      queryClient.invalidateQueries({ queryKey: ["monthlyStats", deviceId] });
    },
  });

  const todayRecord = todayQuery.data;
  const hasCheckedIn = !!todayRecord?.checkInTime;
  const hasCheckedOut = !!todayRecord?.checkOutTime;

  const clockStr = now.toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const dateDisplayStr = now.toLocaleDateString("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  const stats = statsQuery.data;
  const monthLabel = `${year}年${month}月`;

  let statusLabel = "未打卡";
  let statusVariant: "secondary" | "default" = "secondary";
  if (hasCheckedIn && !hasCheckedOut) {
    statusLabel = "上班中";
    statusVariant = "default";
  } else if (hasCheckedOut) {
    statusLabel = "已下班";
    statusVariant = "default";
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-lg mx-auto px-4 pt-6 pb-20 space-y-4">

        {/* Clock */}
        <Card>
          <CardContent className="p-6 text-center bg-gradient-to-br from-primary/10 to-primary/5">
            <div className="text-5xl font-mono font-bold tracking-wider tabular-nums">
              {clockStr}
            </div>
            <div className="text-sm text-muted-foreground mt-2">{dateDisplayStr}</div>
          </CardContent>
        </Card>

        {/* Today's punch card */}
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">今日打卡</CardTitle>
                <span className="text-sm text-muted-foreground">· {userName}</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={statusVariant} className="text-xs">
                  {statusLabel}
                </Badge>
                <button
                  onClick={onChangeName}
                  className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
                >
                  换人
                </button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-3">
            {hasCheckedIn && (
              <div className="flex gap-3 text-sm text-muted-foreground bg-muted/50 rounded-lg p-3">
                <div className="flex-1 text-center">
                  <div className="text-xs mb-1">上班时间</div>
                  <div className="font-semibold text-foreground font-mono">
                    {formatTime(todayRecord!.checkInTime!)}
                  </div>
                </div>
                {hasCheckedOut && (
                  <>
                    <div className="w-px bg-border" />
                    <div className="flex-1 text-center">
                      <div className="text-xs mb-1">下班时间</div>
                      <div className="font-semibold text-foreground font-mono">
                        {formatTime(todayRecord!.checkOutTime!)}
                      </div>
                    </div>
                    <div className="w-px bg-border" />
                    <div className="flex-1 text-center">
                      <div className="text-xs mb-1">工时</div>
                      <div className="font-semibold text-foreground">
                        {formatHours(todayRecord!.workHours)}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {(checkInMutation.error || checkOutMutation.error) && (
              <div className="text-sm text-red-500 text-center py-1">
                {checkInMutation.error?.message || checkOutMutation.error?.message}
              </div>
            )}

            <div className="flex gap-3">
              {!hasCheckedIn && (
                <Button
                  className="flex-1 h-14 text-base font-semibold bg-blue-500 hover:bg-blue-600 text-white"
                  onClick={() => checkInMutation.mutate()}
                  disabled={checkInMutation.isPending || todayQuery.isLoading}
                >
                  {checkInMutation.isPending ? "打卡中..." : "🏢 上班打卡"}
                </Button>
              )}
              {hasCheckedIn && !hasCheckedOut && (
                <Button
                  className="flex-1 h-14 text-base font-semibold bg-green-500 hover:bg-green-600 text-white"
                  onClick={() => checkOutMutation.mutate()}
                  disabled={checkOutMutation.isPending || todayQuery.isLoading}
                >
                  {checkOutMutation.isPending ? "打卡中..." : "🏠 下班打卡"}
                </Button>
              )}
              {hasCheckedIn && hasCheckedOut && (
                <div className="flex-1 h-14 flex items-center justify-center rounded-lg bg-muted text-muted-foreground text-sm font-medium">
                  ✅ 今日打卡完成
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Monthly Stats */}
        <div>
          <h2 className="text-sm font-medium text-muted-foreground mb-2 px-1">{monthLabel}统计</h2>
          <div className="flex gap-2">
            <StatCard icon="📅" title="出勤天数" value={stats ? `${stats.attendanceDays}天` : "--"} />
            <StatCard icon="⏱️" title="累计工时" value={stats ? `${stats.totalWorkHours}h` : "--"} />
            <StatCard icon="📊" title="日均工时" value={stats ? `${stats.avgWorkHours}h` : "--"} />
            <StatCard icon="⚠️" title="异常天数" value={stats ? `${stats.shortDays}天` : "--"} sub="<8小时" />
          </div>
        </div>

        {/* Recent Records */}
        <div>
          <h2 className="text-sm font-medium text-muted-foreground mb-2 px-1">最近打卡记录</h2>
          <Card>
            <CardContent className="p-0">
              {recentQuery.isLoading && (
                <div className="text-center text-muted-foreground py-8 text-sm">加载中...</div>
              )}
              {recentQuery.data?.length === 0 && (
                <div className="text-center text-muted-foreground py-8 text-sm">暂无打卡记录</div>
              )}
              {recentQuery.data && recentQuery.data.length > 0 && (
                <div className="divide-y">
                  {recentQuery.data.map((record, idx) => (
                    <div
                      key={record.id}
                      className={`flex items-center px-4 py-3 gap-3 ${idx === 0 ? "rounded-t-xl" : ""} ${idx === recentQuery.data!.length - 1 ? "rounded-b-xl" : ""}`}
                    >
                      <div className="w-28 shrink-0">
                        <div className="text-sm font-medium">{formatDate(record.date)}</div>
                        <div className="text-xs text-muted-foreground">{getDayOfWeek(record.date)}</div>
                      </div>
                      <div className="flex-1 flex gap-2 text-sm">
                        <div className="text-center">
                          <div className="text-xs text-muted-foreground">上班</div>
                          <div className="font-mono">{record.checkInTime ? formatTime(record.checkInTime) : "--:--"}</div>
                        </div>
                        <div className="text-muted-foreground self-center text-xs">→</div>
                        <div className="text-center">
                          <div className="text-xs text-muted-foreground">下班</div>
                          <div className="font-mono">{record.checkOutTime ? formatTime(record.checkOutTime) : "--:--"}</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {record.workHours != null ? (
                          <div className={`text-sm font-semibold ${record.workHours >= 8 ? "text-green-500" : "text-amber-500"}`}>
                            {formatHours(record.workHours)}
                          </div>
                        ) : (
                          <Badge variant="secondary" className="text-xs">进行中</Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

      </div>
    </main>
  );
}
