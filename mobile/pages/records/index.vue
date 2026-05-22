<script setup lang="ts">
import { onShow } from "@dcloudio/uni-app";
import { ref } from "vue";
import { apiRequest } from "../../utils/api";

type RecordRow = {
  id: string;
  date: string;
  slot: "morning" | "evening";
  source?: string | null;
  status: string;
  occurred_at?: string | null;
  reason?: string | null;
};

const records = ref<RecordRow[]>([]);
const loading = ref(false);
const error = ref("");
const from = ref(daysAgo(6));
const to = ref(today());

const slotText: Record<string, string> = {
  morning: "早卡",
  evening: "晚卡"
};

const statusText: Record<string, string> = {
  success: "成功",
  already_done: "已打卡",
  skipped_non_workday: "非工作日",
  failed: "失败"
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function today(): string {
  return formatDate(new Date());
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return formatDate(date);
}

function displayStatus(status: string): string {
  return statusText[status] || status;
}

function goDetail(record: RecordRow) {
  uni.navigateTo({ url: `/pages/records/detail?id=${encodeURIComponent(record.id)}` });
}

function refreshDateRange() {
  from.value = daysAgo(6);
  to.value = today();
}

async function loadRecords() {
  refreshDateRange();
  loading.value = true;
  error.value = "";
  try {
    const result = await apiRequest<{ records: RecordRow[] }>(`/records?from=${from.value}&to=${to.value}`);
    records.value = result.records || [];
  } catch {
    error.value = "记录加载失败";
    records.value = [];
  } finally {
    loading.value = false;
  }
}

onShow(loadRecords);
</script>

<template>
  <view class="page records-page">
    <view class="toolbar">
      <view>
        <text class="page-title">历史记录</text>
        <text class="page-subtitle">{{ from }} 至 {{ to }}</text>
      </view>
      <button class="small-button" :disabled="loading" @click="loadRecords">刷新</button>
    </view>

    <view v-if="error" class="notice">{{ error }}</view>
    <view v-else-if="loading" class="empty">正在加载...</view>
    <view v-else-if="records.length === 0" class="empty">近 7 天暂无记录</view>

    <view v-else class="record-list">
      <view v-for="record in records" :key="record.id" class="record-row" @click="goDetail(record)">
        <view class="row-main">
          <text class="row-title">{{ record.date }} {{ slotText[record.slot] || record.slot }}</text>
          <text class="row-meta">{{ record.occurred_at || record.reason || "-" }}</text>
        </view>
        <text class="status-chip" :class="'status-' + record.status">{{ displayStatus(record.status) }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.records-page {
  padding: 24rpx;
}

.toolbar,
.record-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
}

.page-title,
.page-subtitle,
.row-title,
.row-meta {
  display: block;
}

.page-title {
  color: #1f2933;
  font-size: 34rpx;
  font-weight: 700;
  line-height: 1.35;
}

.page-subtitle,
.row-meta {
  color: #697586;
  font-size: 24rpx;
  line-height: 1.45;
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

.notice,
.empty {
  margin-top: 22rpx;
  padding: 24rpx;
  background: #ffffff;
  border: 1rpx solid #d8dee6;
  border-radius: 8rpx;
  color: #697586;
  font-size: 26rpx;
}

.notice {
  background: #fff4ed;
  border-color: #ffd6ae;
  color: #b42318;
}

.record-list {
  margin-top: 22rpx;
}

.record-row {
  min-height: 104rpx;
  margin-bottom: 14rpx;
  padding: 20rpx 22rpx;
  background: #ffffff;
  border: 1rpx solid #d8dee6;
  border-radius: 8rpx;
}

.row-main {
  min-width: 0;
  flex: 1;
}

.row-title {
  overflow: hidden;
  color: #1f2933;
  font-size: 28rpx;
  font-weight: 600;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-chip {
  flex-shrink: 0;
  min-width: 96rpx;
  min-height: 48rpx;
  padding: 0 14rpx;
  border-radius: 6rpx;
  font-size: 24rpx;
  font-weight: 600;
  line-height: 48rpx;
  text-align: center;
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
</style>
