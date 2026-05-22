<script setup lang="ts">
import { ref } from "vue";
import { apiRequest } from "../../utils/api";

type Slot = "morning" | "evening";
type ManualStatus = "success" | "already_done" | "skipped_non_workday" | "failed";

const slotOptions: Array<{ label: string; value: Slot; time: string }> = [
  { label: "早卡", value: "morning", time: "09:00:00" },
  { label: "晚卡", value: "evening", time: "18:00:00" }
];

const statusOptions: Array<{ label: string; value: ManualStatus }> = [
  { label: "成功", value: "success" },
  { label: "已打卡", value: "already_done" },
  { label: "非工作日跳过", value: "skipped_non_workday" },
  { label: "失败", value: "failed" }
];

const date = ref(today());
const slotIndex = ref(0);
const statusIndex = ref(0);
const note = ref("");
const loading = ref(false);

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function selectedSlot() {
  return slotOptions[slotIndex.value] || slotOptions[0];
}

function selectedStatus() {
  return statusOptions[statusIndex.value] || statusOptions[0];
}

function onSlotChange(event: { detail: { value: string | number } }) {
  slotIndex.value = Number(event.detail.value);
}

function onStatusChange(event: { detail: { value: string | number } }) {
  statusIndex.value = Number(event.detail.value);
}

function onDateChange(event: { detail: { value: string } }) {
  date.value = event.detail.value;
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function save() {
  if (!isIsoDate(date.value)) {
    uni.showToast({ title: "日期格式应为 YYYY-MM-DD", icon: "none" });
    return;
  }
  if (!note.value.trim()) {
    uni.showToast({ title: "请输入备注", icon: "none" });
    return;
  }

  loading.value = true;
  try {
    await apiRequest<{ id: string }>("/records/manual", {
      method: "POST",
      data: {
        date: date.value,
        slot: selectedSlot().value,
        status: selectedStatus().value,
        occurredAt: `${date.value}T${selectedSlot().time}+08:00`,
        note: note.value.trim()
      }
    });
    uni.showToast({ title: "已保存", icon: "success" });
    await wait(400);
    uni.navigateBack();
  } catch {
    uni.showToast({ title: "保存失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <view class="page manual-page">
    <view class="form-panel">
      <view class="field">
        <text class="label">日期</text>
        <picker mode="date" :value="date" @change="onDateChange">
          <view class="picker-field">{{ date }}</view>
        </picker>
      </view>

      <view class="field-row">
        <view class="field half">
          <text class="label">时段</text>
          <picker :range="slotOptions" range-key="label" :value="slotIndex" @change="onSlotChange">
            <view class="picker-field">{{ selectedSlot().label }}</view>
          </picker>
        </view>

        <view class="field half">
          <text class="label">状态</text>
          <picker :range="statusOptions" range-key="label" :value="statusIndex" @change="onStatusChange">
            <view class="picker-field">{{ selectedStatus().label }}</view>
          </picker>
        </view>
      </view>

      <view class="field">
        <text class="label">备注</text>
        <textarea v-model="note" class="textarea" maxlength="200" placeholder="补录原因或核验来源" placeholder-class="placeholder" />
      </view>

      <button class="primary-button" :loading="loading" :disabled="loading" @click="save">提交</button>
    </view>
  </view>
</template>

<style scoped>
.manual-page {
  padding: 24rpx;
}

.form-panel {
  padding: 24rpx;
  background: #ffffff;
  border: 1rpx solid #d8dee6;
  border-radius: 8rpx;
}

.field {
  margin-bottom: 22rpx;
}

.field-row {
  display: flex;
  gap: 16rpx;
}

.field.half {
  flex: 1;
  min-width: 0;
}

.label {
  display: block;
  margin-bottom: 10rpx;
  color: #364152;
  font-size: 24rpx;
}

.picker-field,
.textarea {
  width: 100%;
  background: #f8fafc;
  border: 1rpx solid #cfd6df;
  border-radius: 8rpx;
  color: #1f2933;
  font-size: 28rpx;
}

.picker-field {
  height: 80rpx;
  padding: 0 22rpx;
  line-height: 80rpx;
}

.textarea {
  min-height: 176rpx;
  padding: 18rpx 22rpx;
  line-height: 1.5;
}

.placeholder {
  color: #9aa4b2;
}

.primary-button {
  height: 84rpx;
  margin: 8rpx 0 0;
  background: #1f6feb;
  border-radius: 8rpx;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  line-height: 84rpx;
}

.primary-button[disabled] {
  background: #8bb7f0;
  color: #ffffff;
}
</style>
