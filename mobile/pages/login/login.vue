<script setup lang="ts">
import { ref } from "vue";
import { login } from "../../utils/api";

const username = ref("");
const password = ref("");
const loading = ref(false);

async function submit() {
  if (!username.value.trim() || !password.value) {
    uni.showToast({ title: "请输入账号和密码", icon: "none" });
    return;
  }

  loading.value = true;
  try {
    await login(username.value.trim(), password.value);
    uni.redirectTo({ url: "/pages/index/index" });
  } catch {
    uni.showToast({ title: "登录失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <view class="page login-page">
    <view class="login-panel">
      <text class="eyebrow">Auto Clock In</text>
      <text class="title">打卡记录</text>

      <view class="field">
        <text class="label">账号</text>
        <input v-model="username" class="input" placeholder="请输入账号" placeholder-class="placeholder" />
      </view>

      <view class="field">
        <text class="label">密码</text>
        <input v-model="password" class="input" password placeholder="请输入密码" placeholder-class="placeholder" />
      </view>

      <button class="primary-button" :loading="loading" :disabled="loading" @click="submit">登录</button>
    </view>
  </view>
</template>

<style scoped>
.login-page {
  display: flex;
  align-items: center;
  padding: 40rpx 28rpx;
}

.login-panel {
  width: 100%;
  padding: 36rpx 28rpx;
  background: #ffffff;
  border: 1rpx solid #d8dee6;
  border-radius: 8rpx;
}

.eyebrow {
  display: block;
  color: #697586;
  font-size: 24rpx;
  line-height: 1.4;
}

.title {
  display: block;
  margin: 8rpx 0 32rpx;
  color: #1f2933;
  font-size: 38rpx;
  font-weight: 700;
  line-height: 1.3;
}

.field {
  margin-bottom: 22rpx;
}

.label {
  display: block;
  margin-bottom: 10rpx;
  color: #364152;
  font-size: 24rpx;
}

.input {
  width: 100%;
  height: 84rpx;
  padding: 0 22rpx;
  background: #f8fafc;
  border: 1rpx solid #cfd6df;
  border-radius: 8rpx;
  color: #1f2933;
  font-size: 28rpx;
}

.placeholder {
  color: #9aa4b2;
}

.primary-button {
  height: 84rpx;
  margin-top: 10rpx;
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
