export const deviceStatusLabels: Record<string, string> = {
  online: "在线",
  offline: "离线",
  maintenance: "维护中",
};

export const sessionStatusLabels: Record<string, string> = {
  waiting: "等待授权",
  consented: "已同意",
  active: "协助中",
  ended: "已结束",
  declined: "已拒绝",
  expired: "已过期",
};

export const jobStatusLabels: Record<string, string> = {
  queued: "排队中",
  dispatched: "已下发",
  running: "执行中",
  completed: "已完成",
  failed: "失败",
  canceled: "已取消",
};

export const jobTypeLabels: Record<string, string> = {
  install_application: "安装应用",
  run_script: "执行脚本",
  restart: "重启设备",
  shutdown: "关机",
  wake: "网络唤醒",
  message: "发送提示",
  screenshot: "屏幕快照",
  inventory: "资产采集",
  mouse_click: "鼠标控制",
  key_input: "键盘输入",
  hotkey: "组合热键",
  exec_command: "执行命令",
};

export const auditActionLabels: Record<string, string> = {
  session_created: "创建协助",
  consent_granted: "来访者授权",
  consent_declined: "拒绝授权",
  session_joined: "进入协助",
  screen_shared: "开始屏幕共享",
  screen_stopped: "停止共享",
  session_ended: "结束会话",
  control_requested: "请求控制通道",
  message_sent: "发送消息",
  device_registered: "设备建档",
  heartbeat: "Agent 心跳",
  job_created: "创建任务",
  job_dispatched: "任务下发",
  job_completed: "任务完成",
  job_failed: "任务失败",
};

export const allowedJobTypes = [
  "install_application",
  "run_script",
  "restart",
  "shutdown",
  "wake",
  "message",
  "screenshot",
  "inventory",
  "mouse_click",
  "key_input",
  "hotkey",
  "exec_command",
] as const;

export type AllowedJobType = (typeof allowedJobTypes)[number];
