#!/usr/bin/env bash
# 一键启动 / 重启本地开发环境：先 mpm-go，再 mpm-vue3 的 npm run dev。
# 再次执行会停掉已有前后端进程，然后按同样顺序重新启动。
set -euo pipefail
set -m

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="${ROOT}/.run"
GO_DIR="${ROOT}/mpm-go"
VUE_DIR="${ROOT}/mpm-vue3"
GO_BIN="${RUN_DIR}/mpm-go"
GO_PID_FILE="${RUN_DIR}/mpm-go.pid"
VUE_PID_FILE="${RUN_DIR}/mpm-vue3.pid"
GO_LOG="${RUN_DIR}/mpm-go.log"
VUE_LOG="${RUN_DIR}/mpm-vue3.log"
VUE_PORT=3002

mkdir -p "${RUN_DIR}"

GO_PORT=8080
PROPS="${ROOT}/docs/application.properties"
if [[ -f "${PROPS}" ]]; then
  parsed="$(grep -E '^[[:space:]]*server\.port=' "${PROPS}" | tail -n 1 | cut -d= -f2- | tr -d '[:space:]' || true)"
  if [[ -n "${parsed}" ]]; then
    GO_PORT="${parsed}"
  fi
fi

stop_group() {
  local pidfile="$1"
  local name="$2"
  [[ -f "${pidfile}" ]] || return 0
  local pid
  pid="$(cat "${pidfile}" 2>/dev/null || true)"
  rm -f "${pidfile}"
  if [[ -z "${pid}" ]] || ! kill -0 "${pid}" 2>/dev/null; then
    return 0
  fi
  echo "停止 ${name} (pid ${pid})"
  local pgid
  pgid="$(ps -o pgid= -p "${pid}" 2>/dev/null | tr -d '[:space:]' || true)"
  if [[ -n "${pgid}" ]]; then
    kill -- "-${pgid}" 2>/dev/null || kill "${pid}" 2>/dev/null || true
  else
    kill "${pid}" 2>/dev/null || true
  fi
  local _
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "${pid}" 2>/dev/null || return 0
    sleep 0.2
  done
  echo "强制停止 ${name} (pid ${pid})"
  if [[ -n "${pgid}" ]]; then
    kill -9 -- "-${pgid}" 2>/dev/null || kill -9 "${pid}" 2>/dev/null || true
  else
    kill -9 "${pid}" 2>/dev/null || true
  fi
}

stop_port() {
  local port="$1"
  local name="$2"
  local pids pid
  pids="$(lsof -tiTCP:"${port}" -sTCP:LISTEN 2>/dev/null || true)"
  [[ -z "${pids}" ]] && return 0
  echo "停止占用端口 ${port} 的${name}: ${pids//$'\n'/ }"
  for pid in ${pids}; do
    kill "${pid}" 2>/dev/null || true
  done
  sleep 0.3
  pids="$(lsof -tiTCP:"${port}" -sTCP:LISTEN 2>/dev/null || true)"
  for pid in ${pids}; do
    kill -9 "${pid}" 2>/dev/null || true
  done
}

wait_listen() {
  local port="$1"
  local pid="$2"
  local log="$3"
  local name="$4"
  local timeout="$5"
  local i
  for ((i = 0; i < timeout; i++)); do
    if lsof -tiTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1; then
      return 0
    fi
    if ! kill -0 "${pid}" 2>/dev/null; then
      echo "${name} 进程已退出，最近日志："
      tail -n 50 "${log}" || true
      return 1
    fi
    sleep 0.5
  done
  echo "${name} 在 $((timeout / 2)) 秒内未监听端口 ${port}，最近日志："
  tail -n 50 "${log}" || true
  return 1
}

echo "==> 编译 mpm-go"
(cd "${GO_DIR}" && go build -o "${GO_BIN}" .)

if [[ ! -d "${VUE_DIR}/node_modules" ]]; then
  echo "==> 未找到 node_modules，安装前端依赖"
  (cd "${VUE_DIR}" && npm install)
fi

echo "==> 停止已有前后端"
stop_group "${VUE_PID_FILE}" "mpm-vue3"
stop_group "${GO_PID_FILE}" "mpm-go"
stop_port "${VUE_PORT}" "前端"
stop_port "${GO_PORT}" "后端"

echo "==> 启动 mpm-go :${GO_PORT}"
{
  echo
  echo "===== $(date '+%F %T') start mpm-go ====="
} >>"${GO_LOG}"
pushd "${GO_DIR}" >/dev/null
nohup "${GO_BIN}" >>"${GO_LOG}" 2>&1 < /dev/null &
GO_PID=$!
echo "${GO_PID}" >"${GO_PID_FILE}"
disown "${GO_PID}" 2>/dev/null || true
popd >/dev/null
wait_listen "${GO_PORT}" "${GO_PID}" "${GO_LOG}" "mpm-go" 60

echo "==> 启动 mpm-vue3 (npm run dev) :${VUE_PORT}"
{
  echo
  echo "===== $(date '+%F %T') start mpm-vue3 ====="
} >>"${VUE_LOG}"
pushd "${VUE_DIR}" >/dev/null
nohup npm run dev >>"${VUE_LOG}" 2>&1 < /dev/null &
VUE_PID=$!
echo "${VUE_PID}" >"${VUE_PID_FILE}"
disown "${VUE_PID}" 2>/dev/null || true
popd >/dev/null
wait_listen "${VUE_PORT}" "${VUE_PID}" "${VUE_LOG}" "mpm-vue3" 120

echo
echo "已启动"
echo "  后端  pid ${GO_PID}  http://127.0.0.1:${GO_PORT}  日志 ${GO_LOG}"
echo "  前端  pid ${VUE_PID}  http://127.0.0.1:${VUE_PORT}  日志 ${VUE_LOG}"
echo "再次执行 ./dev.sh 会停掉这两个进程并重新启动"
