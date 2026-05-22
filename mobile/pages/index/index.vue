<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { computed, ref } from "vue";
import { apiRequest } from "../../utils/api";

type Slot = "morning" | "evening";

type TodayRecord = {
  id?: string;
  date?: string;
  slot: Slot;
  status: string;
  occurred_at?: string | null;
  reason?: string | null;
  note?: string | null;
  updated_at?: string | null;
};

const records = ref<TodayRecord[]>([]);
const loading = ref(false);
const error = ref("");

const statusText: Record<string, string> = {
  pending: "待执行",
  success: "成功",
  already_done: "已打卡",
  skipped_non_workday: "非工作日跳过",
  failed: "失败"
};

const slotText: Record<Slot, string> = {
  morning: "早卡",
  evening: "晚卡"
};

function recordFor(slot: Slot): TodayRecord | undefined {
  return records.value.find((record) => record.slot === slot);
}

function statusFor(slot: Slot): string {
  return recordFor(slot)?.status || "pending";
}

function formatValue(value?: string | null): string {
  return value || "-";
}

function displayStatus(status: string): string {
  return statusText[status] || status;
}

const nextOrRecent = computed(() => {
  const recent = [...records.value]
    .filter((record) => record.occurred_at || record.updated_at)
    .sort((a, b) => String(b.occurred_at || b.updated_at).localeCompare(String(a.occurred_at || a.updated_at)))[0];

  if (recent) {
    return {
      label: "最近结果",
      value: `${slotText[recent.slot]} ${displayStatus(recent.status)}`,
      meta: formatValue(recent.occurred_at || recent.updated_at)
    };
  }

  if (!recordFor("morning")) {
    return { label: "下一计划", value: "早卡待执行", meta: "等待上报" };
  }

  if (!recordFor("evening")) {
    return { label: "下一计划", value: "晚卡待执行", meta: "等待上报" };
  }

  return { label: "今日状态", value: "今日记录已生成", meta: "-" };
});

async function loadToday() {
  loading.value = true;
  error.value = "";
  try {
    const result = await apiRequest<{ records: TodayRecord[] }>("/records/today");
    records.value = result.records || [];
  } catch {
    error.value = "今日记录加载失败";
    records.value = [];
  } finally {
    loading.value = false;
  }
}

function goRecords() {
  uni.navigateTo({ url: "/pages/records/index" });
}

function goManual() {
  uni.navigateTo({ url: "/pages/manual/edit" });
}

onShow(loadToday);
</script>

<template>
  <view class="page home-page">
    <view class="header-row">
      <view>
        <text class="page-title">今日打卡</text>
        <text class="page-subtitle">{{ loading ? "正在同步..." : "早晚卡执行概览" }}</text>
      </view>
      <button class="small-button" :disabled="loading" @click="loadToday">刷新</button>
    </view>

    <view v-if="error" class="notice error">{{ error }}</view>

    <view class="summary-grid">
      <view class="status-panel">
        <text class="label">早卡</text>
        <text class="status-chip" :class="'status-' + statusFor('morning')">{{ displayStatus(statusFor("morning")) }}</text>
        <text class="meta">{{ formatValue(recordFor("morning")?.occurred_at) }}</text>
      </view>
      <view class="status-panel">
        <text class="label">晚卡</text>
        <text class="status-chip" :class="'status-' + statusFor('evening')">{{ displayStatus(statusFor("evening")) }}</text>
        <text class="meta">{{ formatValue(recordFor("evening")?.occurred_at) }}</text>
      </view>
    </view>

    <view class="info-panel">
      <text class="label">{{ nextOrRecent.label }}</text>
      <text class="info-value">{{ nextOrRecent.value }}</text>
      <text class="meta">{{ nextOrRecent.meta }}</text>
    </view>

    <view class="action-row">
      <button class="secondary-button" @click="goRecords">历史记录</button>
      <button class="secondary-button" @click="goManual">手动补录</button>
    </view>
  </view>
</template>

<style scoped>
.home-page {
  padding: 24rpx;
}

.header-row,
.action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.page-title,
.page-subtitle,
.label,
.meta,
.info-value {
  display: block;
}

.page-title {
  color: #1f2933;
  font-size: 36rpx;
  font-weight: 700;
  line-height: 1.3;
}

.page-subtitle,
.meta {
  color: #697586;
  font-size: 24rpx;
  line-height: 1.5;
}

.small-button {
  width: 132rpx;
  height: 64rpx;
  margin: 0;
  background: #ffffff;
  border: 1rpx solid #cfd6df;
  border-radius: 8rpx;
  color: #364152;
  font-size: 24rpx;
  line-height: 64rpx;
}

.notice {
  margin-top: 20rpx;
  padding: 18rpx 20rpx;
  background: #fff4ed;
  border: 1rpx solid #ffd6ae;
  border-radius: 8rpx;
  color: #b42318;
  font-size: 24rpx;
}

.summary-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
  margin-top: 24rpx;
}

.status-panel,
.info-panel {
  background: #ffffff;
  border: 1rpx solid #d8dee6;
  border-radius: 8rpx;
  padding: 24rpx;
}

.label {
  margin-bottom: 14rpx;
  color: #697586;
  font-size: 24rpx;
  line-height: 1.4;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  min-height: 48rpx;
  padding: 0 16rpx;
  border-radius: 6rpx;
  font-size: 24rpx;
  font-weight: 600;
  line-height: 48rpx;
}

.status-success,
.status-already_done {
  background: #ecfdf3;
  color: #027a48;
}

.status-skipped_non_workday {
  background: #eff8ff;
  color: #175cd3;
}

.status-failed {
  background: #fef3f2;
  color: #b42318;
}

.status-pending {
  background: #f2f4f7;
  color: #475467;
}

.status-panel .meta {
  margin-top: 14rpx;
}

.info-panel {
  margin-top: 16rpx;
}

.info-value {
  color: #1f2933;
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.35;
}

.action-row {
  margin-top: 18rpx;
}

.secondary-button {
  flex: 1;
  height: 76rpx;
  margin: 0;
  background: #ffffff;
  border: 1rpx solid #cfd6df;
  border-radius: 8rpx;
  color: #1f2933;
  font-size: 26rpx;
  line-height: 76rpx;
}
</style>
