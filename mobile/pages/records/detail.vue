<script setup lang="ts">
import { onLoad } from "@dcloudio/uni-app";
import { ref } from "vue";
import { apiRequest } from "../../utils/api";

type RecordDetail = {
  id: string;
  date?: string;
  slot?: string;
  source?: string | null;
  status: string;
  occurred_at?: string | null;
  reason?: string | null;
  note?: string | null;
  script_version?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ExecutionLog = {
  id: string;
  level?: string;
  step?: string;
  message?: string;
  created_at?: string;
};

type DetailResponse = {
  record: RecordDetail;
  logs: ExecutionLog[];
};

const detail = ref<DetailResponse | null>(null);
const loading = ref(false);
const error = ref("");

const statusText: Record<string, string> = {
  success: "成功",
  already_done: "已打卡",
  skipped_non_workday: "非工作日跳过",
  failed: "失败"
};

const slotText: Record<string, string> = {
  morning: "早卡",
  evening: "晚卡"
};

const sourceText: Record<string, string> = {
  autojs: "自动",
  manual: "手动"
};

function displayStatus(status?: string): string {
  return status ? statusText[status] || status : "-";
}

function displayValue(value?: string | null): string {
  return value || "-";
}

function displaySlot(slot?: string | null): string {
  return slot ? slotText[slot] || slot : "-";
}

function displaySource(source?: string | null): string {
  return source ? sourceText[source] || source : "-";
}

async function loadDetail(id: string) {
  if (!id) {
    error.value = "缺少记录 ID";
    return;
  }

  loading.value = true;
  error.value = "";
  try {
    detail.value = await apiRequest<DetailResponse>(`/records/${encodeURIComponent(id)}`);
  } catch {
    error.value = "详情加载失败";
    detail.value = null;
  } finally {
    loading.value = false;
  }
}

onLoad((query) => {
  void loadDetail(String(query.id || ""));
});
</script>

<template>
  <view class="page detail-page">
    <view v-if="loading" class="empty">正在加载...</view>
    <view v-else-if="error" class="notice">{{ error }}</view>

    <view v-else-if="detail" class="detail-content">
      <view class="summary-panel">
        <view class="summary-head">
          <view>
            <text class="page-title">{{ displayValue(detail.record.date) }} {{ displaySlot(detail.record.slot) }}</text>
            <text class="page-subtitle">{{ displaySource(detail.record.source) }}</text>
          </view>
          <text class="status-chip" :class="'status-' + detail.record.status">{{ displayStatus(detail.record.status) }}</text>
        </view>

        <view class="field-grid">
          <view class="field">
            <text class="label">原因</text>
            <text class="value">{{ displayValue(detail.record.reason) }}</text>
          </view>
          <view class="field">
            <text class="label">脚本版本</text>
            <text class="value">{{ displayValue(detail.record.script_version) }}</text>
          </view>
          <view class="field">
            <text class="label">发生时间</text>
            <text class="value">{{ displayValue(detail.record.occurred_at) }}</text>
          </view>
          <view class="field">
            <text class="label">更新时间</text>
            <text class="value">{{ displayValue(detail.record.updated_at) }}</text>
          </view>
          <view class="field full">
            <text class="label">备注</text>
            <text class="value">{{ displayValue(detail.record.note) }}</text>
          </view>
        </view>
      </view>

      <view class="section-head">
        <text class="section-title">执行日志</text>
        <text class="section-meta">{{ detail.logs.length }} 条</text>
      </view>

      <view v-if="detail.logs.length === 0" class="empty">暂无日志</view>
      <view v-for="log in detail.logs" v-else :key="log.id" class="log-row">
        <view class="log-head">
          <text class="log-step">{{ displayValue(log.step) }}</text>
          <text class="log-level" :class="'level-' + (log.level || 'info')">{{ displayValue(log.level) }}</text>
        </view>
        <text class="log-message">{{ displayValue(log.message) }}</text>
        <text class="log-time">{{ displayValue(log.created_at) }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.detail-page {
  padding: 24rpx;
}

.summary-panel,
.log-row,
.empty,
.notice {
  background: #ffffff;
  border: 1rpx solid #d8dee6;
  border-radius: 8rpx;
}

.summary-panel {
  padding: 24rpx;
}

.summary-head,
.log-head,
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
}

.page-title,
.page-subtitle,
.label,
.value,
.section-title,
.section-meta,
.log-step,
.log-message,
.log-time {
  display: block;
}

.page-title {
  color: #1f2933;
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.35;
}

.page-subtitle,
.label,
.section-meta,
.log-time {
  color: #697586;
  font-size: 24rpx;
  line-height: 1.45;
}

.status-chip,
.log-level {
  flex-shrink: 0;
  min-height: 48rpx;
  padding: 0 14rpx;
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

.status-failed,
.level-error {
  background: #fef3f2;
  color: #b42318;
}

.field-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18rpx;
  margin-top: 24rpx;
}

.field.full {
  grid-column: 1 / -1;
}

.value {
  margin-top: 6rpx;
  overflow-wrap: break-word;
  color: #1f2933;
  font-size: 26rpx;
  line-height: 1.5;
}

.section-head {
  margin: 26rpx 0 12rpx;
}

.section-title {
  color: #1f2933;
  font-size: 28rpx;
  font-weight: 700;
}

.log-row {
  margin-bottom: 14rpx;
  padding: 20rpx 22rpx;
}

.log-step {
  color: #1f2933;
  font-size: 26rpx;
  font-weight: 600;
}

.log-level {
  min-height: 42rpx;
  background: #f2f4f7;
  color: #475467;
  line-height: 42rpx;
}

.level-warn {
  background: #fffaeb;
  color: #b54708;
}

.level-info {
  background: #eff8ff;
  color: #175cd3;
}

.log-message {
  margin-top: 10rpx;
  color: #364152;
  font-size: 26rpx;
  line-height: 1.5;
}

.log-time {
  margin-top: 8rpx;
}

.empty,
.notice {
  padding: 24rpx;
  color: #697586;
  font-size: 26rpx;
}

.notice {
  background: #fff4ed;
  border-color: #ffd6ae;
  color: #b42318;
}
</style>
